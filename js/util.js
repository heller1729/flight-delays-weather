const C = {}, YC = {};
let RAMP = [];

function readTheme() {
  const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue("--" + k).trim();
  Object.assign(C, {
    hot: v("hot"), hotInk: v("hot-ink"), hotPale: v("hot-pale"), cool: v("cool"), coolPale: v("cool-pale"),
    amber: v("amber"), wine: v("wine"), red: v("red"),
    ink: v("ink"), ink2: v("ink2"), mute: v("mute"), grid: v("grid"), line: v("line"), surf: v("card"), bg: v("bg"),
    grey: v("other"), pale: v("pale"), zebra: v("zebra"), band: v("band"), hiText: v("ramp-hi-text")
  });
  C.orange = C.hot; C.blue = C.cool; C.green = C.amber;
  Object.assign(YC, { 2022: C.amber, 2023: C.hot, 2024: C.wine });
  RAMP = v("ramp").split(",").map(x => x.trim());
}

function setTheme(t, save) {
  document.documentElement.dataset.theme = t;
  if (save) try { localStorage.setItem("theme", t); } catch (e) { }
  readTheme();
  const b = document.getElementById("theme-btn");
  if (b) b.setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
}
readTheme();

const YRS = [2022, 2023, 2024];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MIN_FL = 30;

const SEAS = [
  { k: "w", lab: "Winter (Dec to Feb)", m: [12, 1, 2] },
  { k: "w5", lab: "Winter (Nov to Mar)", m: [11, 12, 1, 2, 3] },
  { k: "s", lab: "Summer (Jun to Aug)", m: [6, 7, 8] },
  { k: "y", lab: "Whole year", m: d3.range(1, 13) },
  ...MONL.map((n, i) => ({ k: "m" + (i + 1), lab: n, m: [i + 1] }))
];
const seas = k => SEAS.find(s => s.k === k);

const tab = t => t.rows.map(r => Object.fromEntries(t.cols.map((c, i) => [c, r[i]])));
const pct = (v, d = 1) => v == null || !isFinite(v) ? "n/a" : (v * 100).toFixed(d) + "%";
const fnum = d3.format(",");
const f1 = v => v == null || !isFinite(v) ? "n/a" : v.toFixed(1);
const pts = (v, d = 1) => v == null || !isFinite(v) ? "n/a" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v * 100).toFixed(d);

const M = {
  cr: {
    lab: "Cancelled", unit: "% of arriving flights", short: "cancelled",
    f: s => s.cx / s.fl, fmt: v => pct(v, v < 0.1 ? 2 : 1), tick: v => (v * 100).toFixed(0) + "%",
    th: [0.01, 0.02, 0.03, 0.04, 0.06]
  },
  dr: {
    lab: "Delayed 15+ min", unit: "% of arriving flights", short: "delayed 15+ min",
    f: s => s.dl / s.fl, fmt: v => pct(v, 1), tick: v => (v * 100).toFixed(0) + "%",
    th: [0.15, 0.18, 0.21, 0.24, 0.28]
  },
  wn: {
    lab: "Weather + NAS delay", unit: "minutes per arriving flight", short: "weather + NAS min per flight",
    f: s => (s.wx + s.nas) / s.fl, fmt: v => f1(v) + " min", tick: v => v,
    th: [3, 5, 7, 9, 12]
  },
  mpd: {
    lab: "When late, minutes late", unit: "average minutes per delayed flight, cancellations excluded", short: "min late per delayed flight",
    f: s => s.mins / s.dl, fmt: v => f1(v) + " min", tick: v => v,
    th: [55, 62, 69, 76, 85]
  }
};

const KEYS = ["fl", "cx", "dl", "mins", "wx", "nas", "la", "ca", "sec"];
function zero() { const o = {}; KEYS.forEach(k => o[k] = 0); return o; }
function addRow(o, r, ext) {
  for (const k of KEYS) o[k] += r[k] - (ext ? 0 : (r["x" + k] || 0));
  return o;
}

const tip = {
  el: null,
  show(ev, html) {
    this.el = this.el || document.getElementById("tip");
    this.el.innerHTML = html;
    this.el.classList.add("on");
    this.move(ev);
  },
  move(ev) {
    if (!this.el) return;
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = ev.clientY - h - 14;
    this.el.style.left = Math.max(8, x) + "px";
    this.el.style.top = Math.max(8, y) + "px";
  },
  hide() { if (this.el) this.el.classList.remove("on"); }
};
const row = (a, b) => `<div class="r"><span>${a}</span><span>${b}</span></div>`;

function bindTip(sel, html) {
  sel.on("mouseenter", (ev, d) => tip.show(ev, html(d)))
    .on("mousemove", ev => tip.move(ev))
    .on("mouseleave", () => tip.hide());
}

function hl(root, k, a = "k") {
  const cls = a === "k" ? "dim" : "dimy";
  root.selectAll(`[data-${a}]`).classed(cls, function () { return k != null && !this.dataset[a].split("|").includes(String(k)); });
}

function hover(sel, root, key) {
  return sel.on("mouseenter.hl", (ev, d) => hl(root, key(d))).on("mouseleave.hl", () => hl(root, null));
}

function linkLegend(id, roots) {
  const el = d3.select("#" + id), its = el.selectAll(".it[data-key]");
  const pin = () => el.attr("data-pin") || null;
  const set = k => roots.forEach(r => hl(d3.select(r), k, "y"));
  its.on("mouseenter", function () { set(this.dataset.key); })
    .on("mouseleave", () => set(pin()))
    .on("click", function () {
      const k = pin() === this.dataset.key ? null : this.dataset.key;
      el.attr("data-pin", k);
      its.classed("off", function () { return k != null && this.dataset.key !== k; });
      set(k);
    });
  set(pin());
  its.classed("off", function () { return pin() != null && this.dataset.key !== pin(); });
}

function spark(items, fmt, o = {}) {
  const w = o.w || 220, lw = o.lw || 42, vw = o.vw || 58, rh = 17, bw = w - lw - vw;
  const vs = items.filter(d => d.v != null).map(d => d.v);
  const lo = Math.min(0, d3.min(vs) ?? 0), hi = Math.max(0, d3.max(vs) ?? 1);
  const x = v => lw + bw * (v - lo) / ((hi - lo) || 1);
  let s = `<svg class="spk" width="${w}" height="${items.length * rh + 2}">`;
  if (lo < 0) s += `<line x1="${x(0)}" x2="${x(0)}" y1="0" y2="${items.length * rh}" stroke="currentColor" stroke-opacity=".45"/>`;
  items.forEach((d, i) => {
    const y = i * rh, b = d.hi ? ' font-weight="700"' : "";
    s += `<text x="0" y="${y + 12}"${b}>${d.lab}</text>`;
    if (d.v == null) { s += `<text x="${w}" y="${y + 12}" text-anchor="end" opacity=".7">${d.none || "n/a"}</text>`; return; }
    const a = x(Math.min(0, d.v)), e = x(Math.max(0, d.v));
    s += `<rect x="${a}" y="${y + 4}" width="${Math.max(1.5, e - a)}" height="10" rx="2" fill="${d.col}"${d.dim ? ' fill-opacity=".45"' : ""}/>`;
    s += `<text x="${w}" y="${y + 12}" text-anchor="end"${b}>${fmt(d.v)}</text>`;
  });
  return s + "</svg>";
}

function legend(id, items) {
  const el = d3.select("#" + id).html("");
  items.forEach(it => {
    if (it.ramp) {
      const g = el.append("span").attr("class", "it grp");
      g.append("span").attr("class", "ttl").text(it.ramp);
      const rp = g.append("span").attr("class", "ramp");
      it.cols.forEach(c => rp.append("span").style("background", c));
      const rl = g.append("span").attr("class", "rlab");
      it.labs.forEach(l => rl.append("span").text(l));
      return;
    }
    const s = el.append("span").attr("class", "it");
    if (it.key != null) s.attr("data-key", it.key).attr("title", "Hover to focus, click to keep it focused");
    const sw = s.append("span").attr("class", "sw " + (it.type || ""));
    if (it.type === "hollow") sw.style("border-color", it.col);
    else sw.style("background", it.col);
    if (it.dash) sw.style("border-style", "dashed");
    s.append("span").text(it.lab);
  });
}

function frame(id, h, m) {
  const el = d3.select("#" + id).html("");
  const W = el.node().clientWidth || 600;
  const svg = el.append("svg").attr("width", W).attr("height", h).attr("viewBox", `0 0 ${W} ${h}`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  return { svg, g, W, w: W - m.l - m.r, h: h - m.t - m.b };
}

function hbar(x0, x1, y, h, r = 4) {
  const w = Math.abs(x1 - x0);
  r = Math.min(r, w, h / 2);
  if (w < 0.5) return `M${x0},${y}h0.5v${h}h-0.5Z`;
  if (x1 >= x0) return `M${x0},${y}H${x1 - r}Q${x1},${y} ${x1},${y + r}V${y + h - r}Q${x1},${y + h} ${x1 - r},${y + h}H${x0}Z`;
  return `M${x0},${y}H${x1 + r}Q${x1},${y} ${x1},${y + r}V${y + h - r}Q${x1},${y + h} ${x1 + r},${y + h}H${x0}Z`;
}
function vbar(x, w, y0, y1, r = 4) {
  const h = Math.abs(y0 - y1);
  r = Math.min(r, h, w / 2);
  if (h < 0.5) return `M${x},${y0}h${w}v-0.5h${-w}Z`;
  return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
}

function axisB(g, x, h, fmt, n) {
  return g.append("g").attr("class", "ax").attr("transform", `translate(0,${h})`)
    .call(d3.axisBottom(x).ticks(n || 5).tickFormat(fmt).tickSize(0).tickPadding(8));
}
function gridV(g, x, h, n) {
  g.append("g").attr("class", "gl").selectAll("line").data(x.ticks(n || 5)).join("line")
    .attr("x1", d => x(d)).attr("x2", d => x(d)).attr("y1", 0).attr("y2", h);
}
function gridH(g, y, w, n) {
  g.append("g").attr("class", "gl").selectAll("line").data(y.ticks(n || 5)).join("line")
    .attr("y1", d => y(d)).attr("y2", d => y(d)).attr("x1", 0).attr("x2", w);
}
function axLab(g, x, y, txt, anchor = "middle", rot = false) {
  const t = g.append("text").attr("class", "ax-lab").attr("text-anchor", anchor).text(txt);
  if (rot) t.attr("transform", `translate(${x},${y}) rotate(-90)`);
  else t.attr("x", x).attr("y", y);
  return t;
}

function fillSelect(id, opts, val) {
  const s = d3.select("#" + id);
  s.selectAll("option").data(opts).join("option").attr("value", d => d.k).text(d => d.lab);
  if (val != null) s.property("value", val);
  return s;
}

function onResize(fn) {
  let t, w = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === w) return;
    w = window.innerWidth;
    clearTimeout(t);
    t = setTimeout(fn, 150);
  });
}
