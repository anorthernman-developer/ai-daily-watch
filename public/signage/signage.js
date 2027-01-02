/* AI Daily Watch signage: split-flap engine and page logic. Vanilla JS, no dependencies. */
(function () {
  "use strict";
  var CHARSET = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:'-/&+!?%$()#=@\"";
  var script = document.currentScript;
  var FEED = (script && script.getAttribute("data-feed")) || "../data/signage.json";
  var PAGE = document.body.getAttribute("data-page") || "board";
  var params = new URLSearchParams(location.search);
  var reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function num(name, def, min, max) {
    var v = parseFloat(params.get(name));
    if (!isFinite(v)) return def;
    return Math.min(max, Math.max(min, v));
  }
  var SPEED = num("speed", 1, 0.25, 4);          // >1 = faster
  var ROWS = Math.round(num("rows", PAGE === "board" ? 10 : 8, 3, 16));
  var TOPIC = (params.get("topic") || "").trim().toUpperCase();
  var theme = (params.get("theme") || "").toLowerCase();
  if (theme === "light" || theme === "dark") document.documentElement.setAttribute("data-theme", theme);

  var FLIP = reduced ? 1 : Math.round(90 / SPEED);  // ms per half flip
  document.documentElement.style.setProperty("--flip", FLIP + "ms");
  var STEP = FLIP * 2 + 12;

  /* ---------------- sound (off by default, 's' toggles) ---------------- */
  var sound = { on: false, ctx: null };
  function click() {
    if (!sound.on) return;
    try {
      if (!sound.ctx) sound.ctx = new (window.AudioContext || window.webkitAudioContext)();
      var ctx = sound.ctx, t = ctx.currentTime;
      var len = Math.floor(ctx.sampleRate * 0.025);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      var src = ctx.createBufferSource(); src.buffer = buf;
      var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1800 + Math.random() * 900; bp.Q.value = 1.2;
      var g = ctx.createGain(); g.gain.value = 0.05;
      src.connect(bp); bp.connect(g); g.connect(ctx.destination); src.start(t);
    } catch (e) { /* audio unavailable */ }
  }

  /* ---------------- flap cells ---------------- */
  function normChar(c) {
    c = (c || " ").toUpperCase();
    if (c === "\u2019" || c === "\u2018") c = "'";
    if (c === "\u201C" || c === "\u201D") c = '"';
    if (c === "\u2013" || c === "\u2014") c = "-";
    return CHARSET.indexOf(c) >= 0 ? c : " ";
  }
  function makeCell() {
    var el = document.createElement("span");
    el.className = "cell";
    el.innerHTML = '<span class="h t s"><span></span></span><span class="h b s"><span></span></span>' +
                   '<span class="h t ft"><span></span></span><span class="h b fb"><span></span></span>';
    var q = el.querySelectorAll(".h > span");
    el._p = { st: q[0], sb: q[1], ft: q[2], fb: q[3] };
    el._cur = " ";
    el._timer = null;
    el._queue = [];
    return el;
  }
  function paint(el, c) {
    var p = el._p;
    p.st.textContent = c; p.sb.textContent = c;
    el._cur = c;
  }
  function flipOnce(el, next, done) {
    var p = el._p, cur = el._cur;
    p.st.textContent = next;   // revealed as the old top falls
    p.ft.textContent = cur;    // old top, falling
    p.sb.textContent = cur;    // old bottom stays until covered
    p.fb.textContent = next;   // new bottom, falling into place
    el.classList.remove("flipping");
    void el.offsetWidth;
    el.classList.add("flipping");
    click();
    el._timer = setTimeout(function () {
      el.classList.remove("flipping");
      paint(el, next);
      done();
    }, STEP);
  }
  function run(el) {
    if (el._busy) return;
    el._busy = true;
    (function next() {
      if (!el._queue.length) { el._busy = false; return; }
      var n = el._queue.shift();
      if (n === el._cur) { next(); return; }
      flipOnce(el, n, next);
    })();
  }
  function setCell(el, target, animate) {
    target = normChar(target);
    if (target === el._cur && !el._queue.length) return false;
    if (!animate || reduced) {
      clearTimeout(el._timer); el._queue = []; el._busy = false;
      el.classList.remove("flipping");
      paint(el, target);
      return true;
    }
    // build the drum sequence from current to target
    var seq = [], i = CHARSET.indexOf(el._cur), j = CHARSET.indexOf(target), guard = 0;
    if (i < 0) i = 0;
    while (i !== j && guard++ < CHARSET.length) { i = (i + 1) % CHARSET.length; seq.push(CHARSET[i]); }
    if (seq.length > 7) seq = seq.slice(seq.length - 7); // keep long runs brisk
    el._queue = seq;
    run(el);
    return true;
  }
  function Flaps(container, len, opts) {
    opts = opts || {};
    this.el = container;
    this.len = len;
    this.align = opts.align || "left";
    this.cells = [];
    container.classList.add("flaps");
    if (this.align === "right") container.classList.add("right");
    for (var k = 0; k < len; k++) { var c = makeCell(); container.appendChild(c); this.cells.push(c); }
    this.value = null;
  }
  Flaps.prototype.set = function (text, animate, delay) {
    text = String(text == null ? "" : text).toUpperCase();
    if (text.length > this.len) text = text.slice(0, this.len);
    var pad = this.len - text.length;
    var chars = this.align === "right" ? (new Array(pad + 1).join(" ") + text) : (text + new Array(pad + 1).join(" "));
    if (chars === this.value) return false;
    this.value = chars;
    var self = this;
    for (var k = 0; k < this.len; k++) {
      (function (k) {
        var ch = chars[k];
        if (!animate) { setCell(self.cells[k], ch, false); return; }
        setTimeout(function () { setCell(self.cells[k], ch, true); }, (delay || 0) + k * Math.round(28 / SPEED));
      })(k);
    }
    return true;
  };

  /* ---------------- data ---------------- */
  var state = { items: [], generated: null, page: 0, hero: 0, loaded: false };
  function fmtDay(iso) {
    if (!iso) return "";
    var d = new Date(iso + "T12:00:00Z");
    if (isNaN(d)) return "";
    var day = ("0" + d.getUTCDate()).slice(-2);
    var mon = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"][d.getUTCMonth()];
    return day + mon;
  }
  function srcLabel(s) {
    s = (s || "").toUpperCase();
    s = s.replace(/^(WWW|NEWS|BLOGS?|FINANCE)\./, "");
    if (s.length > srcLen) s = s.replace(/\.(COM|NEWS|AI|ORG|NET|CO\.UK|CO)$/, "");
    if (s.length > srcLen) s = s.slice(0, srcLen);
    return s;
  }
  function applyFilter(items) {
    if (!TOPIC) return items;
    return items.filter(function (i) {
      return (i.category || "").toUpperCase() === TOPIC || (i.source || "").toUpperCase().indexOf(TOPIC) >= 0 ||
             (i.headline || "").toUpperCase().indexOf(TOPIC) >= 0;
    });
  }
  function load() {
    return fetch(FEED + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        var items = applyFilter((d.items || []).filter(function (i) { return i && i.headline; }));
        if (!items.length && TOPIC) items = (d.items || []).filter(function (i) { return i && i.headline; });
        if (items.length) {
          state.items = items;
          state.generated = d.generated_at || null;
          state.loaded = true;
          render(false);
          stamp();
        }
      })
      .catch(function (e) { console.warn("signage feed:", e.message); stamp(true); });
  }
  function stamp(failed) {
    var el = document.getElementById("updated");
    if (!el) return;
    if (!state.generated) { el.textContent = failed ? "Feed unavailable" : ""; return; }
    var d = new Date(state.generated);
    var s = d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).toUpperCase().replace(",", "");
    el.textContent = "Updated " + s + (failed ? " (offline, showing last feed)" : "");
  }

  /* ---------------- clock ---------------- */
  var lastDay = "";
  function tickClock() {
    var now = new Date();
    var hm = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
    var sec = now.toLocaleTimeString("en-GB", { second: "2-digit", timeZone: "Europe/London" });
    var clocks = document.querySelectorAll("[data-clock]");
    for (var i = 0; i < clocks.length; i++) {
      var f = clocks[i]._flaps;
      if (!f) { f = clocks[i]._flaps = new Flaps(clocks[i], 5); }
      f.set(hm.replace(":", ":"), state.loaded && f.value !== null);
    }
    var sEl = document.getElementById("secs");
    if (sEl) sEl.textContent = sec;
    var day = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
    if (day !== lastDay) {
      lastDay = day;
      var dEls = document.querySelectorAll("[data-date]");
      for (var j = 0; j < dEls.length; j++) dEls[j].textContent = day;
    }
  }

  /* ---------------- rows ---------------- */
  var rows = [];
  function buildRows(host, n, withSource) {
    rows = [];
    host.innerHTML = "";
    host.style.setProperty("--rows", n);
    for (var r = 0; r < n; r++) {
      var row = document.createElement("div");
      row.className = "row";
      var t = document.createElement("div"); t.className = "time";
      var c = document.createElement("div"); c.className = "topic";
      var h = document.createElement("div"); h.className = "head";
      row.appendChild(t); row.appendChild(c); row.appendChild(h);
      var s = null;
      if (withSource) { s = document.createElement("div"); s.className = "src"; row.appendChild(s); }
      host.appendChild(row);
      rows.push({ el: row, time: t, topic: c, head: h, src: s });
    }
  }
  function fitHeadlineChars() {
    // measure how many flap cells fit the headline column
    var probe = rows[0] && rows[0].head;
    if (!probe) return 30;
    var had = probe.classList.contains("flaps");
    if (!had) probe.classList.add("flaps");
    var fs = parseFloat(getComputedStyle(probe).fontSize) || 30;
    if (!had) probe.classList.remove("flaps");
    var w = probe.clientWidth;
    var cw = fs * 0.66, gap = fs * 0.07;
    return Math.max(12, Math.floor((w + gap) / (cw + gap)));
  }
  var headLen = 30, srcLen = 14;
  function initRowFlaps(withSource) {
    headLen = fitHeadlineChars();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      r.time.innerHTML = ""; r.topic.innerHTML = ""; r.head.innerHTML = "";
      r.fTime = new Flaps(r.time, 5);
      r.fTopic = new Flaps(r.topic, 7);
      r.fHead = new Flaps(r.head, headLen);
      if (withSource) { r.src.innerHTML = ""; r.fSrc = new Flaps(r.src, srcLen, { align: "right" }); }
    }
  }
  function showPage(p, animate) {
    var n = rows.length, items = state.items;
    if (!items.length) return;
    var pages = Math.max(1, Math.ceil(items.length / n));
    p = ((p % pages) + pages) % pages;
    state.page = p;
    for (var r = 0; r < n; r++) {
      var it = items[p * n + r];
      var row = rows[r];
      var delay = animate ? r * Math.round(110 / SPEED) : 0;
      row.el.style.visibility = "visible";
      row.fTime.set(it ? (it.time || fmtDay(it.date) || "") : "", animate, delay);
      row.fTopic.set(it ? it.category || "" : "", animate, delay + 40);
      row.fHead.set(it ? fitWords(it.headline, headLen) : "", animate, delay + 80);
      if (row.fSrc) row.fSrc.set(it ? srcLabel(it.source) : "", animate, delay + 120);
      row.el.setAttribute("aria-label", it ? (it.headline + ", " + (it.source || "")) : "");
    }
    var pg = document.getElementById("pages");
    if (pg) {
      pg.innerHTML = "";
      for (var k = 0; k < pages; k++) { var b = document.createElement("i"); if (k === p) b.className = "on"; pg.appendChild(b); }
    }
    var pc = document.getElementById("pagecount");
    if (pc) pc.textContent = "Page " + (p + 1) + " of " + pages + "  ·  " + items.length + " stories";
  }

  /* ---------------- hero (signage) ---------------- */
  var HERO_MS = Math.round(12000 / SPEED), PAGE_MS = Math.round(15000 / SPEED);
  var heroTimer = null;
  function heroList() { return state.items.slice(0, Math.min(8, state.items.length)); }
  function showHero(i) {
    var list = heroList();
    if (!list.length) return;
    i = ((i % list.length) + list.length) % list.length;
    state.hero = i;
    var it = list[i];
    var h = document.getElementById("hero");
    document.getElementById("hero-cat").textContent = it.category || "AI";
    document.getElementById("hero-num").textContent = ("0" + (i + 1)).slice(-2) + " / " + ("0" + list.length).slice(-2);
    var title = it.title || it.headline;
    var h2 = document.getElementById("hero-title");
    h2.textContent = title;
    // fit headline: shrink for long titles
    var size = title.length > 110 ? 4.4 : title.length > 80 ? 5.0 : title.length > 50 ? 5.8 : 6.8;
    h2.style.setProperty("--herofs", size + "vh");
    document.getElementById("hero-sum").textContent = it.summary || "";
    var link = document.getElementById("hero-src");
    link.textContent = it.source || "";
    if (/^https?:\/\//.test(it.url || "")) link.href = it.url; else link.removeAttribute("href");
    document.getElementById("hero-date").textContent = fmtDay(it.date);
    h.classList.remove("swap"); void h.offsetWidth; h.classList.add("swap");
    var prog = document.getElementById("hero-prog");
    prog.style.transition = "none"; prog.style.transform = "scaleX(0)";
    void prog.offsetWidth;
    prog.style.transition = "transform " + HERO_MS + "ms linear"; prog.style.transform = "scaleX(1)";
  }

  /* ---------------- ticker ---------------- */
  function buildTicker() {
    var track = document.getElementById("ticker-track");
    if (!track) return;
    var items = state.items;
    var html = items.map(function (it) {
      return '<span class="it"><b>' + esc(it.category) + '</b><span>' + esc(sentence(it.title || it.headline)) + '</span><i>' + esc(it.source) + '</i></span><span class="sep">&#9632;</span>';
    }).join("");
    track.innerHTML = html + html;
    var w = track.scrollWidth / 2;
    track.style.setProperty("--crawl", Math.max(40, Math.round(w / (window.innerWidth / 28) / SPEED)) + "s");
  }
  function fitWords(text, len) {
    var t = String(text == null ? "" : text).toUpperCase().trim();
    if (t.length <= len) return t;
    var cut = t.slice(0, len + 1);
    var i = cut.lastIndexOf(" ");
    if (i >= Math.floor(len * 0.6)) cut = cut.slice(0, i);
    else cut = t.slice(0, len);
    cut = cut.replace(/[\s,:;\-]+$/, "");
    // drop a dangling short connector at the end
    return cut;
  }
  function sentence(s) {
    s = String(s || "");
    if (s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|[.!?]\s+)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    return s;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------------- render ---------------- */
  var firstRender = true;
  function render(fromResize) {
    var withSource = PAGE === "board";
    if (firstRender || fromResize) {
      buildRows(document.getElementById("rows"), ROWS, withSource);
      initRowFlaps(withSource);
      firstRender = false;
    }
    showPage(state.page, state.loaded && !fromResize ? true : true);
    if (PAGE === "signage") { showHero(state.hero); buildTicker(); }
  }

  /* ---------------- controls ---------------- */
  var idleTimer = null;
  function wakeCursor() {
    document.body.classList.remove("hide-cursor");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { document.body.classList.add("hide-cursor"); }, 3000);
  }
  function fullscreen() {
    var d = document, el = d.documentElement;
    if (!d.fullscreenElement) { (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el); }
    else { (d.exitFullscreen || d.webkitExitFullscreen || function () {}).call(d); }
  }
  var wakeLock = null;
  function keepAwake() {
    if (!("wakeLock" in navigator)) return;
    navigator.wakeLock.request("screen").then(function (w) { wakeLock = w; }).catch(function () {});
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") keepAwake(); });
  document.addEventListener("mousemove", wakeCursor);
  document.addEventListener("keydown", function (e) {
    var k = e.key.toLowerCase();
    if (k === "f") fullscreen();
    else if (k === "s") {
      sound.on = !sound.on;
      if (sound.on && !sound.ctx) { try { sound.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (x) {} }
      var s = document.getElementById("sound"); if (s) s.textContent = sound.on ? "Sound on" : "Sound off";
      if (sound.on) click();
    } else if (e.key === "ArrowRight") { showPage(state.page + 1, true); }
    else if (e.key === "ArrowLeft") { showPage(state.page - 1, true); }
    wakeCursor();
  });
  document.addEventListener("click", function () { keepAwake(); });

  /* ---------------- start ---------------- */
  function start() {
    var tf = document.getElementById("topicfilter");
    if (tf) tf.textContent = TOPIC ? "Filter: " + TOPIC : "";
    tickClock();
    setInterval(tickClock, 1000);
    load().then(function () {
      setInterval(load, 5 * 60 * 1000);
      setInterval(function () { if (state.items.length > rows.length) showPage(state.page + 1, true); }, PAGE_MS);
      if (PAGE === "signage") heroTimer = setInterval(function () { showHero(state.hero + 1); }, HERO_MS);
    });
    var rt = null;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { if (state.loaded) { firstRender = true; render(true); } }, 250);
    });
    wakeCursor();
    keepAwake();
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(start); else start();
})();
