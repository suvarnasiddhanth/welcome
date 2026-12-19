Arcade.register({
  id: 'coin-flip',
  title: 'Coin Flip',
  blurb: 'Heads or tails. Keep a running tally.',
  icon: '🪙',
  mount(c) {
    const EDGE = 14, HALF = 0.047;           // coin thickness: 14 stacked discs, ±4.7% of the coin's diameter
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let heads = 0, tails = 0, angle = 0, busy = false, size = 150, ricochets = 0, pendingFit = false;
    let look = null;                          // coin look (Arcade.coins): metal, size scale... set once the picker is attached
    const history = [];
    let anims = [];                           // animations of the flight in progress
    let flight = null;                        // our own description of that flight (see stateAt)
    const wallet = Arcade.wallet, START_GOLD = wallet.START;   // the Gold balance lives in the wallet (shared with the shop)
    const ESCAPE_JACKPOT_MULT = 10, ESCAPE_JACKPOT_CAP = 100;   // reaching space with a bet: the stake comes back, plus 10x the stake (at most +100 Gold)
    let tossStreak = null;                    // Diamond coin: the win streak this toss was thrown with (null if it isn't equipped)
    let tossMoon = null;                      // Lunar coin: the moon phase this toss was thrown under (null if it isn't equipped)
    let gold = START_GOLD, betSide = null, betAmt = 1, activeBet = null;   // activeBet: the stake locked in for the toss in the air
    let shakePending = false;                 // Shake is saved as on but waiting for a tap (iPhones need one to allow motion)
    let escaped = false;                      // the coin has left the atmosphere and needs a reset
    const KEY_REPEAT_MS = 400;                // holding Enter/Space ricochets at most once per this many ms
    const ESC_DONE_TEXT = "I can't see the coin anymore.";   // shown once the coin reaches ORBIT_M
    let lastKeyHit = 0;
    const SWIPE_PX = 40;                      // how far up a finger must travel (quickly) to count as a swipe
    const SHAKE_DELTA = 30;                   // shake strength: change in acceleration (m/s²) between motion samples; lower = more sensitive
    const M_PER_COIN = 0.8;                   // metres per coin-diameter, regardless of window size
    const BOOST = 1.08;                       // each ricochet's kick is 8% stronger than the one before
    const ESCAPE_M = 10000000;                // above 10,000 km the coin never comes back
    const ORBIT_M = 400000000, ESC_MS = 60000; // it keeps climbing to 400,000 km (about the Moon's distance) over 60 s
    const ESC_EASE = (x) => x * x;            // accelerating away

    // Long flights are time-compressed (square-root curve for short hops, logarithmic beyond ~2000px),
    // so even a 10 km climb takes seconds, not minutes.
    const X0 = 2000, LOG_K = 8;
    const airTime = (x, k) => k * (x <= X0 ? Math.sqrt(x) : Math.sqrt(X0) + LOG_K * Math.log(x / X0));
    const fmtHeight = (m) => (m < 1000 ? m.toFixed(1) + ' m' : m < 10000000 ? (m / 1000).toFixed(2) + ' km' : (m / 1000).toFixed(1) + ' km · space');

    // The same cubic-bezier curves CSS uses, so JS can predict exactly where the coin is at any moment
    // without ever touching the DOM (no layout reads, no per-frame style recalculation).
    function bezier(x1, y1, x2, y2) {
      const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
      const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
      const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t;
      return (x) => {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        let lo = 0, hi = 1, t = x;
        for (let i = 0; i < 24; i++) {
          const v = X(t);
          if (Math.abs(v - x) < 1e-5) break;
          v < x ? (lo = t) : (hi = t);
          t = (lo + hi) / 2;
        }
        return Y(t);
      };
    }
    const RISE_CSS = 'cubic-bezier(.2,.75,.4,1)', FALL_CSS = 'cubic-bezier(.6,0,.9,.55)', SPIN_CSS = 'cubic-bezier(.25,.55,.35,1)';
    const RISE = bezier(.2, .75, .4, 1), FALL = bezier(.6, 0, .9, .55), SPIN = bezier(.25, .55, .35, 1);
    const EASE = [RISE, FALL, RISE, FALL];

    // Where is the coin `ms` milliseconds into flight `f`? (height above rest, tilt, spin)
    function stateAt(f, ms) {
      const p = Math.min(1, Math.max(0, ms / f.total));
      let i = 0;
      while (i < 3 && p >= f.os[i + 1]) i++;
      const e = EASE[i]((p - f.os[i]) / (f.os[i + 1] - f.os[i]));
      const lerp = (arr) => arr[i] + (arr[i + 1] - arr[i]) * e;
      const h = lerp(f.hs);
      return { h, y: -h, z: lerp(f.zs), a: f.a0 + (f.next - f.a0) * SPIN(p) };
    }
    // Time into the current flight: read from the animation itself, falling back to the wall clock.
    const curMs = () => { const t = anims[0] && anims[0].currentTime; return t == null ? performance.now() - flight.t0 : Number(t); };

    const edges = Array.from({ length: EDGE }, (_, i) =>
      `<i class="edge" style="--k:${(-HALF + (2 * HALF * i) / (EDGE - 1)).toFixed(4)}"></i>`).join('');

    c.innerHTML = `
      <div class="coin-wrap">
        <div class="shadow" id="shadow"></div>
        <div class="toss" id="toss" role="button" tabindex="0" aria-label="Flip the coin">
          <div class="coin" id="coin">
            ${edges}
            <div class="face front"><div class="rim"><span>H</span></div><i class="shine"></i></div>
            <div class="face back"><div class="rim"><span>T</span></div><i class="shine"></i></div>
          </div>
        </div>
        <div class="burst" id="burst"></div>
      </div>
      <div class="altitude" id="alt" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M1 20 9 6l4.5 7L16 9l7 11z"/></svg>
        <span class="up">↑</span><span>Height</span><b id="altNum">0.0 m</b>
      </div>
      <div class="gold" id="gold" aria-label="Balance: 10 Gold"><i class="gold-coin" aria-hidden="true"></i><span id="goldNum">10</span> Gold</div>
      <p class="result" aria-live="polite">Ready when you are.</p>
      <div class="bet" id="bet">
        <div class="bet-controls" id="betControls">
          <span class="bet-label">Bet</span>
          <div class="seg" role="group" aria-label="Bet on">
            <button type="button" class="seg-btn" data-side="h" aria-pressed="false">Heads</button>
            <button type="button" class="seg-btn" data-side="t" aria-pressed="false">Tails</button>
          </div>
          <div class="stepper" role="group" aria-label="Bet amount in Gold">
            <button type="button" class="step" id="betDown" aria-label="Lower bet">−</button>
            <output id="betAmt">1</output>
            <button type="button" class="step" id="betUp" aria-label="Raise bet">+</button>
            <button type="button" class="max" id="betMax">Max</button>
          </div>
        </div>
        <div class="broke" id="broke" hidden><span>Out of Gold</span><button type="button" class="max" id="startOver">Start over</button></div>
      </div>
      <div class="row">
        <button class="btn" id="flip">Flip</button>
        <label class="switch"><input type="checkbox" id="rico" role="switch"><span class="knob" aria-hidden="true"></span>Ricochet</label>
        <label class="switch" id="shakeSw" hidden><input type="checkbox" id="shake" role="switch"><span class="knob" aria-hidden="true"></span>Shake</label>
      </div>
      <p class="hint" id="hint">Turn on Ricochet to click the coin midair.</p>
      <p class="tally">Heads <b id="h">0</b> · Tails <b id="t">0</b></p>
      <div class="history" id="hist" aria-label="Recent flips"></div>`;

    const $ = (s) => c.querySelector(s);
    const toss = $('#toss'), coin = $('#coin'), shadow = $('#shadow'), burst = $('#burst');
    const out = $('.result'), btn = $('#flip'), rico = $('#rico'), hint = $('#hint');

    // Ricochet and Shake are remembered per visitor, like the background and coin choices.
    const KEY_RICO = 'arcade.coin.ricochet', KEY_SHAKE = 'arcade.coin.shake';
    const saved = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: it just won't persist */ } };
    rico.checked = saved(KEY_RICO) === '1';

    // ---- betting: pick a side and a stake. The stake leaves the balance when the coin is tossed; a win pays double. ----
    const KEY_BET = 'arcade.coin.bet';
    const wholeNumber = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : d; };
    gold = wallet.get();
    betAmt = Math.max(1, wholeNumber(saved(KEY_BET), 1));
    const goldEl = $('#gold'), goldNum = $('#goldNum'), betControls = $('#betControls'), broke = $('#broke');
    const sideBtns = [...c.querySelectorAll('.seg-btn')], amtEl = $('#betAmt');
    const downBtn = $('#betDown'), upBtn = $('#betUp'), maxBtn = $('#betMax');
    const fmt = (n) => n.toLocaleString();
    let goldTimer = 0;
    function flashGold(kind) {                              // briefly tint the balance green (won) or red (staked)
      goldEl.classList.remove('up', 'down'); void goldEl.offsetWidth; goldEl.classList.add(kind);
      clearTimeout(goldTimer); goldTimer = setTimeout(() => goldEl.classList.remove(kind), 900);
    }
    function setGold(n) { wallet.set(n); }                  // the wallet saves it and tells us (and the Customize panel) the new balance
    let resetBtn = null;                                    // Customize > Gold > Reset progress
    function renderBet() {
      betAmt = Math.min(Math.max(1, betAmt), Math.max(1, gold));
      goldNum.textContent = fmt(gold);
      goldEl.setAttribute('aria-label', `Balance: ${fmt(gold)} Gold`);
      const poor = gold <= 0 && !activeBet;
      betControls.hidden = poor; broke.hidden = !poor;
      const locked = busy || escaped;                       // no changing a bet once the coin is in the air
      if (resetBtn) resetBtn.disabled = locked;
      sideBtns.forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.side === betSide)); b.disabled = locked; });
      amtEl.textContent = fmt(betAmt);
      const open = !locked && betSide !== null;
      downBtn.disabled = !open || betAmt <= 1;
      upBtn.disabled = maxBtn.disabled = !open || betAmt >= gold;
      if (!escaped) btn.textContent = betSide ? `Bet ${fmt(betAmt)} · Flip` : 'Flip';
    }
    sideBtns.forEach((b) => { b.onclick = () => { if (busy || escaped || gold <= 0) return; betSide = betSide === b.dataset.side ? null : b.dataset.side; renderBet(); }; });
    const changeBet = (n) => { betAmt = Math.min(Math.max(1, n), Math.max(1, gold)); save(KEY_BET, String(betAmt)); renderBet(); };
    downBtn.onclick = () => changeBet(betAmt - 1);
    upBtn.onclick = () => changeBet(betAmt + 1);
    maxBtn.onclick = () => changeBet(gold);
    function resetGold() {                                  // a fresh start (also offered in Customize)
      if (busy || escaped) return;
      setGold(START_GOLD); betSide = null; flashGold('up'); renderBet();
    }
    $('#startOver').onclick = resetGold;
    const offWallet = wallet.onChange((n) => { gold = n; renderBet(); });   // also covers purchases made in the Customize panel
    c.classList.add('coin-stage');

    let flightTimers = [];
    const later = (fn, ms) => { flightTimers.push(setTimeout(fn, ms)); };
    const clearFlight = () => { flightTimers.forEach(clearTimeout); flightTimers = []; anims.forEach((a) => a.cancel()); anims = []; };

    const root = document.documentElement;
    root.classList.add('coin-page');

    // Size the coin so the whole page (coin, button, footer) fits in the window.
    function fit() {
      if (busy) { pendingFit = true; return; }
      const wrap = $('.coin-wrap'), footer = document.querySelector('footer'), main = c.closest('main');
      const measure = (k) => {                                    // k: coin-area height as a multiple of the coin's size
        const top = c.getBoundingClientRect().top + window.scrollY;
        const below = footer.offsetHeight + parseFloat(getComputedStyle(main).paddingBottom);
        const need = top + c.offsetHeight + below;
        return { below, fitMax: Math.floor((wrap.offsetHeight + (root.clientHeight - need)) / k) };   // biggest coin that fits
      };
      // Roomy windows get the full layout. Short ones drop the title and footer (compact), then shrink the toss
      // headroom (tight), and a phone held sideways also hides the hint and tally (tiny).
      root.classList.remove('coin-compact', 'coin-tight', 'coin-tiny');
      c.style.minHeight = '';                                       // measure the content's own height
      let m = measure(2.47), tight = false;
      if (m.fitMax < 90) { root.classList.add('coin-compact'); m = measure(2.47); }
      if (m.fitMax < 70) { root.classList.add('coin-tight'); tight = true; m = measure(1.5); }
      if (m.fitMax < 70) { root.classList.add('coin-tiny'); m = measure(1.5); }   // landscape phone: hide the hint and tally too
      // a default of up to 180px, and the visitor's size choice (never bigger than what fits)
      const base = Math.max(tight ? 40 : 70, Math.min(180, m.fitMax));
      size = Math.max(36, Math.min(Math.floor(base * (look ? look.sizeScale : 1)), Math.max(m.fitMax, base)));
      c.style.setProperty('--coin', size + 'px');
      // This page is self-contained, so it never scrolls: lock the page when everything fits.
      // (In a very cramped window it stays scrollable so nothing becomes unreachable.)
      const bottom = c.getBoundingClientRect().bottom + window.scrollY + m.below;
      const fits = bottom <= root.clientHeight + 1;
      root.classList.toggle('coin-lock', fits);
      // when it fits, let the box grow to fill the rest of the window instead of leaving a gap above the footer
      if (fits) c.style.minHeight = Math.max(0, root.clientHeight - (c.getBoundingClientRect().top + window.scrollY) - m.below) + 'px';
    }
    const onResize = () => fit();
    addEventListener('resize', onResize);
    if (window.visualViewport) visualViewport.addEventListener('resize', onResize);   // phones: address bar showing/hiding
    c.addEventListener('coinresize', onResize);            // fired by the Customize panel when the size changes
    fit();
    if (document.fonts) document.fonts.ready.then(fit);
    // Refit whenever anything around the coin changes size (web font loading in, text wrapping, etc.).
    // The coin area itself isn't observed, so this can't loop.
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
    [document.querySelector('.top'), document.querySelector('footer'), c.previousElementSibling,
      ...[...c.children].filter((n) => !n.classList.contains('coin-wrap') && !n.classList.contains('altitude'))].forEach((n) => n && ro.observe(n));

    // Sparks escalate with the ricochet combo (level): more of them, farther, brighter, more colours,
    // then streaks, falling arcs and expanding shockwave rings.
    // the coin's metal (look.sparks) sets the first two spark colours
    const BASE_SPARKS = ['#ffcf3f', '#ffe58a'];
    const PALETTE_TAIL = ['#ff9f1c', '#ff4d6d', '#ffffff', '#5ad1ff', '#b388ff'];   // added as the combo grows

    const MAX_SPARKS = 150, MAX_RINGS = 15;      // hard budget of live animated elements
    let liveSparks = 0, liveRings = 0;

    function ring(group, L, delay, color) {
      if (liveRings >= MAX_RINGS) return;
      liveRings++;
      const r = document.createElement('i'), d = size * (1.1 + L * 0.25);
      r.className = 'ring';
      r.style.cssText = `width:${d}px;height:${d}px;left:${-d / 2}px;top:${-d / 2}px;border-color:${color}`;
      group.append(r);
      r.animate([{ transform: 'scale(.1)', opacity: 0.9 }, { transform: 'scale(1)', opacity: 0 }],
        { duration: 650, delay, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'backwards' }).onfinish = () => { liveRings--; r.remove(); };
    }

    function sparkle(lift = 0, level = 0) {     // lift: height above the resting spot; level: combo size
      const L = Math.min(level, 8);
      // every burst lives in its own group, so a later burst can't drag earlier sparks along with it
      const group = document.createElement('div');
      group.className = 'burst-group';
      group.style.transform = `translateY(${-lift}px)`;
      burst.append(group);

      const n = Math.max(0, Math.min(90, 14 + L * 9, MAX_SPARKS - liveSparks));
      const reach = 1 + L * 0.2;
      const palette = [...(look ? look.sparks : BASE_SPARKS), ...PALETTE_TAIL];
      const colors = palette.slice(0, Math.min(palette.length, 2 + Math.floor(L * 0.8)));
      const glow = n <= 40;                      // glow (box-shadow) is the costly part, so only on smaller bursts
      if (L >= 2) ring(group, L, 0, colors[colors.length - 1]);
      if (L >= 5) ring(group, L, 120, '#ffffff');
      if (L >= 7) ring(group, L, 240, colors[2]);

      const frag = document.createDocumentFragment();
      let left = n;
      for (let i = 0; i < n; i++) {
        const p = document.createElement('i'), color = colors[Math.floor(Math.random() * colors.length)];
        const streak = L >= 4 && Math.random() < 0.4;
        const w = streak ? 3 : 6 + Math.random() * (2 + L * 1.2), h = streak ? 10 + L * 2 : w;
        const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
        const r = size * (0.47 + Math.random() * 0.33) * reach;
        const dx = Math.cos(a) * r, dy = Math.sin(a) * r * 0.7;
        const drop = L >= 3 ? size * (0.3 + Math.random() * 0.5) : 0;      // gravity pulls big bursts down
        const rot = streak ? (a * 180) / Math.PI - 90 : 45;
        const spin = streak ? 0 : (Math.random() - 0.5) * (360 + L * 180);
        p.className = 'spark';
        p.style.cssText = `width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h / 2}px;background:${color}` + (glow ? `;box-shadow:0 0 ${4 + L * 2}px ${color}` : '');
        frag.append(p);
        liveSparks++;
        p.animate([
          { transform: `translate(0,0) rotate(${rot}deg) scale(1)`, opacity: 1 },
          { transform: `translate(${dx * 0.7}px,${dy * 0.7}px) rotate(${rot + spin / 2}deg) scale(1)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${dx}px,${dy + drop}px) rotate(${rot + spin}deg) scale(0)`, opacity: 0 },
        ], { duration: 700 + Math.random() * 300 + L * 80, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => {
          liveSparks--; p.remove();
          if (--left === 0) setTimeout(() => group.remove(), 800);   // rings finish within ~900ms
        };
      }
      group.append(frag);
      if (n === 0) setTimeout(() => group.remove(), 1000);

      c.querySelectorAll('.shine').forEach((s) => s.animate([
        { transform: 'translateX(-110%)', opacity: 1 }, { transform: 'translateX(110%)', opacity: 1 },
      ], { duration: 650, easing: 'ease-out' }));
    }

    function renderHistory() {
      $('#hist').innerHTML = history.slice(-10).map((r) => `<b class="pip ${r}" title="${r}">${r.toUpperCase()}</b>`).join('');
    }

    function settle(isHeads) {
      isHeads ? heads++ : tails++;
      history.push(isHeads ? 'h' : 't');
      let msg = isHeads ? 'Heads!' : 'Tails!';
      if (activeBet) {                                      // a win pays double the stake; a loss was already taken at the toss
        if ((activeBet.side === 'h') === isHeads) {
          let pay = activeBet.amt * 2, note = '';
          if (tossMoon === look.moon.FULL) {                // Lunar coin, full moon: triple instead of double, the extra capped
            const extra = Math.min(activeBet.amt * (look.moon.MULT - 2), look.moon.BONUS_CAP);
            pay += extra; note = ` · Full moon +${fmt(extra)}`;
          } else if (tossStreak !== null) {                 // Diamond coin: each win in a row raises the multiple
            const mult = Math.min(2 + tossStreak, look.diamond.CAP);
            pay = activeBet.amt * mult; if (mult > 2) { note = ` · Hot streak ×${mult}`; sparkle(0, Math.min(mult, 8)); }
          }
          setGold(gold + pay); flashGold('up'); msg += ` Won ${fmt(pay)} Gold${note}`;
        } else msg += ` Lost ${fmt(activeBet.amt)} Gold`;
        if (tossStreak !== null) { (activeBet.side === 'h') === isHeads ? look.diamond.win() : look.diamond.lose(); }
        activeBet = null; betSide = null;
      }
      if (tossMoon !== null && look) look.moon.advance();   // every landed toss moves the moon on one phase
      tossMoon = null; tossStreak = null;
      out.textContent = msg; renderBet();
      $('#h').textContent = heads; $('#t').textContent = tails;
      renderHistory();
    }

    function setBusy(b) {
      busy = b; btn.disabled = b;
      out.setAttribute('aria-live', b ? 'off' : 'polite');   // don't announce every ricochet
      renderBet(); updateClickable();
    }
    // the coin is clickable when idle, or in the air with Ricochet on
    const touchy = matchMedia('(pointer: coarse)').matches;     // phone or tablet
    function updateClickable() {
      const ok = !busy || rico.checked;
      toss.classList.toggle('ready', ok);
      toss.setAttribute('aria-disabled', String(!ok));
      if (!escaped) hint.textContent = touchy
        ? (shakePending ? 'Tap anywhere once to allow shaking.' : rico.checked ? ($('#shake').checked ? 'Swipe up, tap or shake to ricochet.' : 'Swipe up or tap midair to ricochet.') : 'Turn on Ricochet to swipe or tap midair.')
        : (rico.checked ? 'Click the coin midair to knock it higher.' : 'Turn on Ricochet to click the coin midair.');
    }

    // Where the coin's bottom edge sits in the window when resting; measured once per flip while idle.
    let restBottom = 0, restX = 0, restCY = 0, scroll0 = 0;
    const measureRest = () => {
      const r = toss.getBoundingClientRect();
      restBottom = r.bottom; restX = r.left + r.width / 2; restCY = r.top + r.height / 2; scroll0 = window.scrollY;
    };
    // Pure arithmetic: is a coin `h` px above its rest spot above the top of the window?
    const isOffscreen = (h) => h > restBottom - (window.scrollY - scroll0) - 36;

    // Height meter: pure calculation, no DOM reads. 0.8 m per coin-diameter, so a plain first flip
    // peaks around 1 m regardless of window size.
    const alt = $('#alt'), altNum = $('#altNum');
    let altRaf = 0, lastTxt = '', altShown = false;
    function trackHeight() {
      if (!flight) { alt.classList.remove('show'); altShown = false; altRaf = 0; return; }
      let m, off = true, done = false;
      if (flight.escape) {                                    // escape: a pure number climbing toward orbit
        const t = Math.min(1, (performance.now() - flight.t0) / ESC_MS);
        m = flight.m0 + (ORBIT_M - flight.m0) * ESC_EASE(t);
        done = t >= 1;
        if (done) out.textContent = ESC_DONE_TEXT;            // runs once: the loop stops after this frame
      } else {
        const h = stateAt(flight, curMs()).h;
        m = (h / size) * M_PER_COIN; off = isOffscreen(h);
      }
      if (off !== altShown) { altShown = off; alt.classList.toggle('show', off); }
      if (off) { const txt = fmtHeight(m); if (txt !== lastTxt) { altNum.textContent = txt; lastTxt = txt; } }
      altRaf = done ? 0 : requestAnimationFrame(trackHeight);
    }

    // Trail: a fading streak behind the coin while it flies (toggle in Customize > Effects).
    // Positions come from the flight model, so this reads nothing from the page; it only paints a canvas.
    const TRAIL_MS = 380;                                   // how long a streak lingers
    let trailCv = null, trailCtx = null, trailPts = [], trailRaf = 0;
    const trailOn = () => !!(look && look.trail);
    function trailCanvas() {
      if (!trailCv) { trailCv = document.createElement('canvas'); trailCv.className = 'trail'; c.prepend(trailCv); trailCtx = trailCv.getContext('2d'); }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(document.documentElement.clientWidth * dpr), h = Math.round(document.documentElement.clientHeight * dpr);
      if (trailCv.width !== w || trailCv.height !== h) { trailCv.width = w; trailCv.height = h; }
      trailCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return trailCtx;
    }
    let dust = [];                                          // Lunar coin: twinkling stars that drift off the coin
    const DUST_MS = 900, STAR_COLORS = ['#ffffff', '#d6e6ff', '#ffe9b0'];
    function drawStar(ctx, x, y, r) {                       // a four-pointed twinkle
      ctx.beginPath(); ctx.moveTo(x, y - r);
      ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
      ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
    }
    function clearTrail() { trailPts = []; dust = []; if (trailCv) trailCanvas().clearRect(0, 0, trailCv.width, trailCv.height); }
    function trailFrame(now) {
      trailRaf = 0;
      if (!trailOn()) { clearTrail(); return; }
      const live = flight && !flight.escape;
      const dusty = !!(look && look.moon.active);          // Lunar coin: stars instead of a plain streak
      if (live) {
        const y = restCY - stateAt(flight, curMs()).h - (window.scrollY - scroll0);
        trailPts.push({ t: now, x: restX, y });
        if (dusty && y > -size && dust.length < 160) {      // nothing to see above the window
          for (let n = 0; n < 2; n++) dust.push({ t: now, x: restX + (Math.random() - 0.5) * size * 0.7, y: y + (Math.random() - 0.5) * size * 0.5,
            vx: (Math.random() - 0.5) * 0.04, vy: (Math.random() - 0.3) * 0.05, r: 1.5 + Math.random() * size * 0.05, c: STAR_COLORS[(Math.random() * 3) | 0], p: Math.random() * 6.28 });
        }
      }
      while (trailPts.length && now - trailPts[0].t > TRAIL_MS) trailPts.shift();
      while (dust.length && now - dust[0].t > DUST_MS) dust.shift();

      const ctx = trailCanvas();
      ctx.clearRect(0, 0, trailCv.width, trailCv.height);
      if (trailPts.length > 1) {
        ctx.lineCap = 'round'; ctx.strokeStyle = dusty ? '#bcd2ff' : look.sparks[0]; ctx.globalCompositeOperation = 'lighter';
        for (let i = 1; i < trailPts.length; i++) {
          const a = trailPts[i - 1], b = trailPts[i], f = 1 - (now - b.t) / TRAIL_MS;     // 1 = newest, 0 = about to vanish
          if (f <= 0 || (a.y < -size * 2 && b.y < -size * 2)) continue;                  // nothing to see above the window
          ctx.globalAlpha = f * f * (dusty ? 0.1 : 0.5); ctx.lineWidth = size * (dusty ? 0.06 + 0.16 * f : 0.15 + 0.5 * f);   // stardust: just a faint thread between the stars
          ctx.beginPath(); ctx.moveTo(a.x, Math.max(a.y, -5000)); ctx.lineTo(b.x, Math.max(b.y, -5000)); ctx.stroke();
        }
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      }
      if (dust.length) {                                    // the stars: they drift, shrink and twinkle as they fade
        ctx.globalCompositeOperation = 'lighter';
        for (const d of dust) {
          const age = now - d.t, f = 1 - age / DUST_MS;
          ctx.globalAlpha = Math.max(0, f) * (0.55 + 0.45 * Math.sin(now / 70 + d.p)); ctx.fillStyle = d.c;
          drawStar(ctx, d.x + d.vx * age, d.y + d.vy * age, d.r * (0.5 + f * 0.9));
        }
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      }
      if (live || trailPts.length || dust.length) trailRaf = requestAnimationFrame(trailFrame);
    }
    const startTrail = () => { if (trailOn() && !trailRaf) trailRaf = requestAnimationFrame(trailFrame); };

    // Launch the coin from `from` (a stateAt() result) up to a new apex, then drop it to the ground.
    function launch(from, count) {
      const isHeads = Math.random() < 0.5;                     // only the last launch decides the result
      const target = isHeads ? 0 : 180;

      // how high: each ricochet goes higher than where it was hit (no cap; the height meter covers off-screen)
      const h0 = Math.max(0, -from.y);
      const apex = h0 + size * 1.27 * Math.pow(BOOST, count);   // each ricochet's kick is 18% bigger than the last
      if ((apex / size) * M_PER_COIN >= ESCAPE_M) { leaveAtmosphere(from); return; }   // past 10 km: gone for good

      // flight time follows a falling-body curve, so higher throws take longer
      const u = 150 / size;
      const riseT = airTime((apex - h0) * u, 60), fallT = airTime(apex * u, 52);
      const landT = riseT + fallT, total = landT * 1.163;
      const o1 = riseT / total, o2 = landT / total, o3 = (landT + (total - landT) * 0.5) / total;

      const spins = Math.min(60, Math.max(3, Math.round((total / 1800) * (5 + Math.random() * 2.5))));
      const delta = (((target - from.a) % 360) + 360) % 360;
      const next = Math.round((from.a + spins * 360 + delta) / 180) * 180;

      const sc = (h) => Math.max(0.25, 1 - h / (size * 2.3));  // shadow shrinks with height
      const sh = (h) => ({ transform: `translateX(-50%) scale(${sc(h).toFixed(3)})`, opacity: +(0.4 * Math.pow(sc(h), 1.6)).toFixed(3) });

      // heights, tilts and time offsets at the five keyframes: start, apex, landing, bounce, rest
      const hs = [h0, apex, 0, size * 0.15, 0], zs = [from.z, 9, -3, 1, 0], os = [0, o1, o2, o3, 1];
      const ease = (i) => (i % 2 ? FALL_CSS : RISE_CSS);
      flight = { hs, zs, os, a0: from.a, next, total, t0: performance.now() };

      anims = [
        coin.animate([{ transform: `rotateX(${from.a}deg)` }, { transform: `rotateX(${next}deg)` }],
          { duration: total, easing: SPIN_CSS }),
        toss.animate(os.map((o, i) => ({
          transform: `translateY(${-hs[i]}px) rotate(${zs[i]}deg)`, offset: o, ...(i < 4 && { easing: ease(i) }),
        })), { duration: total }),
        shadow.animate(os.map((o, i) => ({ ...sh(hs[i]), offset: o, ...(i < 4 && { easing: ease(i) }) })), { duration: total }),
      ];
      angle = next;
      coin.style.transform = `rotateX(${angle}deg)`;
      if (!altRaf) altRaf = requestAnimationFrame(trackHeight);
      startTrail();

      later(() => sparkle(0, ricochets), landT);
      later(() => {
        anims = []; flight = null; ricochets = 0; setBusy(false); settle(isHeads);
        if (pendingFit) { pendingFit = false; fit(); }
      }, total);
    }

    // Past 10 km the coin is thousands of screens above the window, so there is nothing to animate:
    // hide it, let the meter run on its own, and offer a Reset.
    // A small banner over the stage, with an optional button. Banners queue up so none is missed.
    let toastEl = null, toastTimer = 0;
    const toastQueue = [];
    function hideToast() {                                  // closes the current banner and shows the next one waiting
      clearTimeout(toastTimer);
      if (toastEl) { toastEl.remove(); toastEl = null; }
      if (toastQueue.length) showToast(...toastQueue.shift());
    }
    function showToast(title, detail, action) {
      if (toastEl) { toastQueue.push([title, detail, action]); return; }
      toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status');
      const t = document.createElement('strong'); t.textContent = title; toastEl.append(t);
      if (detail) { const d = document.createElement('span'); d.textContent = detail; toastEl.append(d); }
      if (action) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'toast-btn'; b.textContent = action.label;
        b.onclick = () => { action.run(); hideToast(); };
        toastEl.append(b);
      }
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'toast-x'; x.setAttribute('aria-label', 'Dismiss'); x.textContent = '×'; x.onclick = hideToast;
      toastEl.append(x);
      c.append(toastEl);
      toastTimer = setTimeout(hideToast, 12000);
    }

    function leaveAtmosphere(from) {
      escaped = true;
      clearFlight();
      toss.style.visibility = shadow.style.visibility = 'hidden';
      flight = { escape: true, m0: (from.h / size) * M_PER_COIN, t0: performance.now() };
      out.setAttribute('aria-live', 'polite');
      out.textContent = 'Left the atmosphere!';
      hint.textContent = 'It is never coming back. Press Reset for a new coin.';
      btn.textContent = 'Reset'; btn.disabled = true;
      if (activeBet) {                                      // a bet on a coin that reaches space: the stake comes back, plus a capped jackpot
        const bonus = Math.min(activeBet.amt * ESCAPE_JACKPOT_MULT, ESCAPE_JACKPOT_CAP);
        setGold(gold + activeBet.amt + bonus); flashGold('up');
        hint.textContent = `Bet returned, plus a ${fmt(bonus)} Gold space bonus. Press Reset for a new coin.`;
        activeBet = null;
      }
      tossMoon = null; tossStreak = null;                   // the coin never landed, so the moon and the streak don't move
      betSide = null; renderBet();
      if (Arcade.shop && !Arcade.shop.isUnlocked('coin:lunar')) {   // the first trip to 10,000 km brings something back
        // this banner goes first; if it completes the collection, the Diamond coin's banner queues up behind it
        showToast('You brought back a Lunar Coin', 'Find it in Customize, under Coin faces.', look && look.equipLunar ? { label: 'Equip now', run: () => look.equipLunar() } : null);
        Arcade.shop.award('coin:lunar');
      }
      later(() => { btn.disabled = false; }, 1500);          // brief delay so a held key can't reset it instantly
      if (!altRaf) altRaf = requestAnimationFrame(trackHeight);
    }

    function reset() {
      escaped = false; flight = null; ricochets = 0; angle = 0;
      clearFlight(); cancelAnimationFrame(altRaf); altRaf = 0;
      alt.classList.remove('show'); altShown = false;
      toss.style.visibility = shadow.style.visibility = '';
      coin.style.transform = 'rotateX(0deg)';
      hideToast(); tossMoon = null; tossStreak = null;
      betSide = null; activeBet = null; out.textContent = 'Ready when you are.';
      setBusy(false);
      if (pendingFit) { pendingFit = false; fit(); }
    }

    function flip() {
      if (escaped) { if (!btn.disabled) reset(); return; }
      if (busy) { if (rico.checked) ricochet(); return; }   // midair clicks only count with Ricochet on
      measureRest();
      setBusy(true); ricochets = 0;
      activeBet = betSide && gold >= 1 ? { side: betSide, amt: Math.min(betAmt, gold) } : null;
      if (activeBet) { setGold(gold - activeBet.amt); flashGold('down'); }
      tossMoon = look && look.moon.active ? look.moon.phase : null;
      tossStreak = look && look.diamond.active && activeBet ? look.diamond.streak : null;     // free tosses don't count
      renderBet();
      out.textContent = '…';
      if (still) {                                          // reduced motion: skip the flight
        const isHeads = Math.random() < 0.5;
        angle = Math.round(angle / 180) * 180;
        if ((Math.abs(angle / 180) % 2 === 0) !== isHeads) angle += 180;
        coin.style.transform = `rotateX(${angle}deg)`;
        settle(isHeads); setBusy(false); return;
      }
      launch({ y: 0, z: 0, a: angle }, 0);
    }

    function ricochet() {
      if (!flight || flight.escape) return;
      const from = stateAt(flight, curMs());                 // pure maths, no DOM reads
      clearFlight();
      ricochets++;
      if (!isOffscreen(from.h)) sparkle(from.h, ricochets);  // nobody can see sparks above the window
      out.textContent = `Ricochet ×${ricochets}!`;
      launch(from, ricochets);
    }

    btn.onclick = flip;
    toss.onclick = flip;
    toss.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      const now = performance.now();
      if (e.repeat && now - lastKeyHit < KEY_REPEAT_MS) return;   // held key: one hit per KEY_REPEAT_MS
      lastKeyHit = now;
      flip();
    };
    rico.onchange = () => { save(KEY_RICO, rico.checked ? '1' : '0'); updateClickable(); };
    setBusy(false);

    // ---- touch and motion input: swipe up and shake do what Space/Enter do (toss, or ricochet in flight) ----
    const kick = () => { if (!escaped) flip(); };          // once the coin has escaped, only the Reset button counts

    // Swipes are read from touch events (not pointer events): they keep arriving even when the browser claims the
    // gesture for scrolling, and they don't make the browser swallow the next tap. The page can't scroll anyway (see .coin-lock).
    let swipe = null;
    const NOT_SWIPE = '.cz-panel, .cz-btn, button, input, label, a, select';        // controls keep their own touches
    const onTouchStart = (e) => {
      const t = e.touches[0];
      swipe = e.touches.length === 1 && !e.target.closest(NOT_SWIPE) ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null;
    };
    const onTouchMove = (e) => {
      if (!swipe || e.touches.length !== 1) { swipe = null; return; }
      if (e.timeStamp - swipe.t > 700) { swipe = null; return; }                  // too slow: a drag, not a flick
      const t = e.touches[0], dy = swipe.y - t.clientY, dx = Math.abs(t.clientX - swipe.x);
      if (dy > SWIPE_PX && dy > dx * 1.2) { swipe = null; kick(); }               // mostly upward and far enough
    };
    const onTouchEnd = () => { swipe = null; };
    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: true });
    document.addEventListener('touchend', onTouchEnd, { passive: true });
    document.addEventListener('touchcancel', onTouchEnd, { passive: true });

    // Shake: a sudden change in the phone's acceleration. Same pace limit as a held key.
    const shakeSw = $('#shakeSw'), shakeCb = $('#shake');
    shakeSw.hidden = !('DeviceMotionEvent' in window && (touchy || 'ontouchstart' in window));
    let sx = null, sy = 0, sz = 0, lastShake = 0;
    function onMotion(e) {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      if (sx !== null && Math.abs(a.x - sx) + Math.abs(a.y - sy) + Math.abs(a.z - sz) > SHAKE_DELTA) {
        const now = performance.now();
        if (now - lastShake >= KEY_REPEAT_MS) { lastShake = now; kick(); }
      }
      sx = a.x; sy = a.y; sz = a.z;
    }
    async function startShake() {                          // resolves true once motion events are flowing
      try {                                                // iPhones ask permission, and only in response to a tap
        if (typeof DeviceMotionEvent.requestPermission === 'function' && (await DeviceMotionEvent.requestPermission()) !== 'granted') return false;
      } catch (err) { return false; }
      addEventListener('devicemotion', onMotion);
      return true;
    }
    const stopShake = () => { removeEventListener('devicemotion', onMotion); sx = null; };
    const shakeBlocked = () => {
      shakeCb.checked = false; save(KEY_SHAKE, '0');
      hint.textContent = 'Motion access was blocked. Allow it in your browser settings to shake.';
    };
    let armed = null;                                      // one-time "first tap" listener while Shake waits for permission
    const disarm = () => { if (armed) { document.removeEventListener('click', armed); document.removeEventListener('touchend', armed); armed = null; } };

    shakeCb.onchange = async () => {
      shakePending = false; disarm();
      if (!shakeCb.checked) { stopShake(); save(KEY_SHAKE, '0'); updateClickable(); return; }
      if (await startShake()) { save(KEY_SHAKE, '1'); updateClickable(); } else shakeBlocked();
    };

    // Restore the saved choice. Most browsers allow motion events straight away; iPhones need a tap first.
    if (!shakeSw.hidden && saved(KEY_SHAKE) === '1') {
      shakeCb.checked = true;
      if (typeof DeviceMotionEvent.requestPermission !== 'function') startShake();
      else {
        shakePending = true;
        armed = async (e) => {
          if (e.target.closest && e.target.closest('#shakeSw')) return;     // tapping the switch itself is handled by the switch
          disarm(); shakePending = false;
          if (await startShake()) updateClickable(); else shakeBlocked();
        };
        document.addEventListener('click', armed); document.addEventListener('touchend', armed);
      }
      updateClickable();
    }

    // Customize panel (top-right of the stage): backgrounds, then the coin's material, faces and shape
    const cz = Arcade.customize && Arcade.customize(c);
    if (cz) Arcade.backgrounds.attach(c, cz);
    if (cz) {
      const rb = document.createElement('button');
      rb.type = 'button'; rb.className = 'cn-reset'; rb.textContent = 'Reset progress';
      rb.onclick = async () => {                              // back to the start: Gold, and every unlock locked again
        if (busy || escaped) return;
        const yes = await cz.confirm({ message: 'Reset your progress?', detail: `Back to ${START_GOLD} Gold, and everything you unlocked is locked again.`, okLabel: 'Reset' });
        if (yes && !busy) { betSide = null; wallet.set(START_GOLD); Arcade.shop.lockAll(); renderBet(); }
      };
      resetBtn = rb;
      cz.add('Gold', rb);
    }
    if (cz && Arcade.coins) { look = Arcade.coins.attach(c, cz, { notify: showToast }); fit(); }   // apply the saved size straight away

    return () => {
      document.removeEventListener('touchstart', onTouchStart); document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd); document.removeEventListener('touchcancel', onTouchEnd);
      removeEventListener('devicemotion', onMotion); disarm(); clearTimeout(goldTimer); offWallet(); toastQueue.length = 0; hideToast();
      if (window.visualViewport) visualViewport.removeEventListener('resize', onResize);
      root.classList.remove('coin-page', 'coin-lock', 'coin-compact', 'coin-tight', 'coin-tiny');
      if (cz) cz.destroy(); flightTimers.forEach(clearTimeout); removeEventListener('resize', onResize); ro.disconnect(); cancelAnimationFrame(raf); cancelAnimationFrame(altRaf); cancelAnimationFrame(trailRaf); if (trailCv) trailCv.remove();
    };
  },
});
