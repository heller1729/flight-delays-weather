const Airports = {
  A: { season: "w", year: "all", meas: "cr", region: "all", ext: true, sel: "ORD", sk: "fl", asc: false },
  rows: [],

  init() {
    const A = this.A;
    fillSelect("ap-season", SEAS, A.season).on("change", e => { A.season = e.target.value; this.update(); });
    fillSelect("ap-year", [{ k: "all", lab: "2022 to 2024" }, ...YRS.map(y => ({ k: String(y), lab: String(y) }))], A.year)
      .on("change", e => { A.year = e.target.value; this.update(); });
    fillSelect("ap-meas", Object.entries(M).map(([k, v]) => ({ k, lab: v.lab })), A.meas)
      .on("change", e => { A.meas = e.target.value; this.update(); });
    d3.select("#ap-ext").on("change", e => { A.ext = e.target.checked; this.update(); });
    d3.selectAll("#ap-ctl .seg button").on("click", e => {
      A.region = e.currentTarget.dataset.r;
      d3.selectAll("#ap-ctl .seg button").classed("on", function () { return this.dataset.r === A.region; });
      if (A.region === "gl" && !AP.get(A.sel).gl) A.sel = "ORD";
      this.update();
    });
    d3.select("#ap-list").selectAll("option").data(D.meta.airports).join("option")
      .attr("value", d => `${d.airport} ${d.city}, ${d.state}`);
    d3.select("#ap-find").on("change", e => {
      const v = e.target.value.trim().toUpperCase();
      const hit = D.meta.airports.find(a => v.startsWith(a.airport + " ") || v === a.airport) ||
        D.meta.airports.find(a => a.city.toUpperCase().startsWith(v));
      if (hit) { this.open(hit.airport, false); e.target.value = ""; }
    });
    this.update();
  },

  months() { return seas(this.A.season).m; },
  label() {
    const s = seas(this.A.season).lab, y = this.A.year === "all" ? "2022 to 2024" : this.A.year;
    return `${s}, ${y}`;
  },

  compute() {
    const ms = new Set(this.months()), A = this.A, yr = A.year === "all" ? null : +A.year;
    return D.meta.airports.map(a => {
      const s = zero();
      let sn = 0, sc = 0, n = 0;
      for (const r of (AMBY.get(a.airport) || [])) {
        if (!ms.has(r.m) || (yr && r.y !== yr)) continue;
        addRow(s, r, A.ext);
        n++;
        if (r.snow != null) { sn += r.snow; sc++; }
      }
      const v = s.fl > 0 ? M[A.meas].f(s) : null;
      return { a, s, v, n, snow: sc ? sn / sc : null, sc, show: A.region === "all" || a.gl };
    }).filter(d => d.s.fl > 0);
  },

  update() {
    this.rows = this.compute();
    const vis = this.rows.filter(d => d.show);
    const t = vis.reduce((o, d) => { KEYS.forEach(k => o[k] += d.s[k]); return o; }, zero());
    const st = [[fnum(vis.length), "airports in view"], [d3.format(".3~s")(t.fl).replace("M", "M").replace("k", "k"), "arriving flights"],
      [pct(t.cx / t.fl, 2), "cancelled", true], [pct(t.dl / t.fl, 1), "delayed 15+ min"], [f1(t.mins / t.dl) + " min", "late on average, when late"]];
    d3.select("#ap-strip").selectAll("div").data(st).join("div").attr("class", d => "s" + (d[2] ? " hot" : ""))
      .html(d => `<b>${d[0]}</b><span>${d[1]}</span>`);
    d3.select("#ap-hint").text(`// ${this.label()} · ${this.A.region === "gl" ? "Great Lakes" : "all US"} · extreme airline-months ${this.A.ext ? "included" : "left out"}. Circles sized by arriving flights; grey = fewer than ${MIN_FL} flights.`);
    this.map();
    this.table();
    this.detail();
  },

  color(d) {
    if (d.s.fl < MIN_FL || d.v == null || !isFinite(d.v)) return C.pale;
    return d3.scaleThreshold().domain(M[this.A.meas].th).range(RAMP)(d.v);
  },

  map() {
    const mm = M[this.A.meas];
    d3.select("#map-title").text(`${mm.lab} (${mm.unit}), by airport`);
    d3.select("#map-sub").text(this.label() + (this.A.region === "gl" ? " · Great Lakes region" : " · all US airports"));
    legend("lg-map", [
      { ramp: `${mm.lab} (${mm.unit})`, cols: RAMP, labs: [...mm.th.map(mm.tick), ""] },
      { lab: `Fewer than ${MIN_FL} flights`, col: C.pale },
      { lab: "Circle size: arriving flights", col: "transparent", type: "hollow dot" }
    ]);
    d3.select("#lg-map .sw.hollow").style("border-color", C.ink2);
    const el = d3.select("#map");
    const W = el.node().clientWidth || 700, H = Math.round(W * 0.62);
    const f = frame("map", H, { t: 0, r: 0, b: 0, l: 0 });
    const proj = d3.geoAlbersUsa().fitExtent([[4, 4], [W - 4, H - 4]], US);
    const path = d3.geoPath(proj);
    const pts = this.rows.map(d => ({ ...d, p: proj([d.a.lon, d.a.lat]) }));
    const on = pts.filter(d => d.p), off = pts.filter(d => !d.p);
    let k = 1, tx = 0, ty = 0;
    if (this.A.region === "gl") {
      const g = on.filter(d => d.show);
      const [x0, x1] = d3.extent(g, d => d.p[0]), [y0, y1] = d3.extent(g, d => d.p[1]);
      k = Math.min(4, 0.86 * Math.min(W / (x1 - x0), H / (y1 - y0)));
      tx = W / 2 - k * (x0 + x1) / 2;
      ty = H / 2 - k * (y0 + y1) / 2;
    }
    const z = f.g.append("g").attr("transform", `translate(${tx},${ty}) scale(${k})`);
    z.append("g").selectAll("path").data(US.features).join("path").attr("class", "state").attr("d", path);
    const mx = d3.max(this.rows, d => d.s.fl);
    const rs = d3.scaleSqrt().domain([0, mx]).range([0, Math.max(14, W / 34)]);
    const sel = this.A.sel;
    const c = z.append("g").selectAll("circle").data(on.sort((a, b) => b.s.fl - a.s.fl)).join("circle")
      .attr("class", d => "ap" + (d.show ? "" : " dim") + (d.a.airport === sel ? " sel" : ""))
      .attr("cx", d => d.p[0]).attr("cy", d => d.p[1])
      .attr("r", d => Math.max(2.6, rs(d.s.fl)) / k)
      .attr("fill", d => this.color(d));
    c.filter(d => d.a.airport === sel).raise();
    bindTip(c, d => this.tipHtml(d));
    c.on("click", (ev, d) => this.open(d.a.airport, false))
      .on("mouseenter.lk", (ev, d) => this.rowHl(d.a.airport)).on("mouseleave.lk", () => this.rowHl(null));
    const ring = z.append("circle").attr("class", "ring").style("display", "none");
    const byAp = new Map(on.map(d => [d.a.airport, d]));
    this.mapHl = code => {
      const d = code && byAp.get(code);
      if (!d || !d.show) { c.classed("soft", false); return ring.style("display", "none"); }
      ring.style("display", null).attr("cx", d.p[0]).attr("cy", d.p[1]).attr("r", (Math.max(2.6, rs(d.s.fl)) + 4) / k).raise();
      c.classed("soft", x => x !== d);
    };
    const lab = on.filter(d => d.show && (d.a.airport === sel || (this.A.region === "gl" ? d.s.fl > mx * 0.12 : d.s.fl > mx * 0.45)));
    z.append("g").selectAll("text").data(lab).join("text").attr("class", "dl")
      .attr("x", d => d.p[0] + (Math.max(2.6, rs(d.s.fl)) + 3) / k).attr("y", d => d.p[1]).attr("dy", d => d.a.airport === "MDW" ? "1.3em" : "0.35em")
      .style("font-size", 11.5 / k + "px").style("paint-order", "stroke").style("stroke", C.surf).style("stroke-width", 3 / k)
      .style("pointer-events", "none").text(d => d.a.airport);
    const ov = off.filter(d => d.show);
    const box = d3.select("#map-off").html("");
    if (ov.length) {
      box.append("span").html("<strong>Not on the map</strong> (territories): ");
      ov.forEach((d, i) => {
        box.append("a").attr("href", "#airports").text(`${d.a.airport} ${d.a.city} (${d.s.fl < MIN_FL ? "under 30 flights" : mm.fmt(d.v)})`)
          .on("click", ev => { ev.preventDefault(); this.open(d.a.airport, false); });
        if (i < ov.length - 1) box.append("span").text(", ");
      });
    }
  },

  tipHtml(d) {
    const s = d.s, a = d.a, thin = s.fl < MIN_FL;
    return `<div class="t">${a.airport} &middot; ${a.city}, ${a.state}</div>` +
      `<div class="m" style="margin:0 0 4px">${a.full}<br>${this.label()}</div>` +
      row("Arriving flights", fnum(s.fl)) +
      row("Cancelled", pct(s.cx / s.fl, 2)) +
      row("Delayed 15+ min", pct(s.dl / s.fl, 1)) +
      row("Weather + NAS min per flight", f1((s.wx + s.nas) / s.fl)) +
      row("When late, minutes late", s.dl ? f1(s.mins / s.dl) : "n/a") +
      row("Expected delay rate*", pct(a.exp, 1)) +
      row("Top airline share", `${a.top_carrier} ${pct(a.top_share, 0)}`) +
      row("Snowfall", d.sc ? `${f1(d.snow)} in/month avg (${d.sc} mo)` : "not measured") +
      `<div class="m">${thin ? "Fewer than 30 flights: rates not reliable. " : ""}*2022 to 2024 delay rate predicted from the airlines that fly here.</div>`;
  },

  rowHl(code) {
    d3.selectAll("#ap-tbl tbody tr").classed("hov", d => d.a.airport === code);
  },

  table() {
    const A = this.A;
    const cols = [
      { k: "ap", lab: "Airport", v: d => d.a.airport, h: d => `<b>${d.a.airport}</b> ${d.a.city}`, l: true },
      { k: "st", lab: "State", v: d => d.a.state, l: true },
      { k: "fl", lab: "Flights", v: d => d.s.fl, h: d => fnum(d.s.fl) },
      { k: "cr", lab: "Cancelled", v: d => d.s.cx / d.s.fl, h: d => pct(d.s.cx / d.s.fl, 2) },
      { k: "dr", lab: "Delayed 15+", v: d => d.s.dl / d.s.fl, h: d => pct(d.s.dl / d.s.fl, 1) },
      { k: "wn", lab: "Wx+NAS min/flight", v: d => (d.s.wx + d.s.nas) / d.s.fl, h: d => f1((d.s.wx + d.s.nas) / d.s.fl) },
      { k: "mpd", lab: "Min late (if late)", v: d => d.s.dl ? d.s.mins / d.s.dl : -1, h: d => d.s.dl ? f1(d.s.mins / d.s.dl) : "n/a" },
      { k: "exp", lab: "Expected delay", v: d => d.a.exp, h: d => pct(d.a.exp, 1) },
      { k: "top", lab: "Top airline", v: d => d.a.top_share, h: d => `${d.a.top_carrier} ${pct(d.a.top_share, 0)}` },
      { k: "sn", lab: "Snow in/mo", v: d => d.snow == null ? -1 : d.snow, h: d => d.snow == null ? `<span class="nm">not measured</span>` : f1(d.snow) }
    ];
    const sc = cols.find(c => c.k === A.sk);
    const data = this.rows.filter(d => d.show).sort((a, b) => {
      const x = sc.v(a), y = sc.v(b);
      return (x < y ? -1 : x > y ? 1 : 0) * (A.asc ? 1 : -1);
    });
    const t = d3.select("#ap-tbl").html("");
    t.append("thead").append("tr").selectAll("th").data(cols).join("th")
      .attr("class", c => (c.l ? "l " : "") + (c.k === A.sk ? "s" + (A.asc ? " up" : "") : ""))
      .attr("title", c => c.k === "exp" ? "2022 to 2024 delay rate predicted from the airlines that fly here" : null)
      .text(c => c.lab)
      .on("click", (ev, c) => { A.asc = A.sk === c.k ? !A.asc : c.l; A.sk = c.k; this.table(); });
    t.append("tbody").selectAll("tr").data(data).join("tr")
      .attr("class", d => (d.s.fl < MIN_FL ? "thin " : "") + (d.a.airport === A.sel ? "sel" : ""))
      .on("click", (ev, d) => this.open(d.a.airport, false))
      .on("mouseenter", (ev, d) => this.mapHl && this.mapHl(d.a.airport))
      .on("mouseleave", () => this.mapHl && this.mapHl(null))
      .selectAll("td").data(d => cols.map(c => ({ c, d }))).join("td")
      .attr("class", x => x.c.k === "ap" ? "l ap" : x.c.l ? "l" : null)
      .attr("title", x => x.c.k === "ap" ? `${x.d.a.airport} ${x.d.a.city}` : null)
      .html(x => x.c.h ? x.c.h(x.d) : x.c.v(x.d));
  },

  open(code, scroll = true) {
    this.A.sel = code;
    if (this.A.region === "gl" && !AP.get(code).gl) {
      this.A.region = "all";
      d3.selectAll("#ap-ctl .seg button").classed("on", function () { return this.dataset.r === "all"; });
      this.update();
    } else {
      this.map();
      this.table();
      this.detail();
    }
    if (scroll) document.getElementById("airports").scrollIntoView({ behavior: "smooth" });
  },

  detail() {
    const A = this.A, a = AP.get(A.sel), d = this.rows.find(r => r.a.airport === A.sel);
    const el = d3.select("#detail").html("");
    el.append("h4").attr("class", "big").text(`${a.airport} · ${a.city}, ${a.state}`);
    const mt = el.append("div").attr("class", "meta");
    mt.append("div").text(a.full);
    const pl = mt.append("div").style("margin-top", "6px");
    if (a.gl) pl.append("span").attr("class", "pill").text("Great Lakes region");
    if (!a.snow_n) pl.append("span").attr("class", "pill warn").text("Snow not measured");
    pl.append("span").attr("class", "pill").text(`${a.n_carriers} airlines · top: ${a.top_carrier} ${pct(a.top_share, 0)}`);
    const s = d ? d.s : zero();
    el.append("div").attr("class", "note").text(this.label() + (A.ext ? "" : ", extreme airline-months left out"));
    const kv = el.append("div").attr("class", "kv");
    [[fnum(s.fl), "arriving flights"], [s.fl ? pct(s.cx / s.fl, 2) : "n/a", "cancelled"],
    [s.fl ? pct(s.dl / s.fl, 1) : "n/a", "delayed 15+ min"], [s.dl ? f1(s.mins / s.dl) + " min" : "n/a", "late on average, when late"]]
      .forEach(([b, t]) => { const x = kv.append("div"); x.append("b").text(b); x.append("span").text(t); });
    if (s.fl && s.fl < MIN_FL) el.append("div").attr("class", "note").text("Fewer than 30 flights in this view, so these rates are not reliable.");

    const mm = M[A.meas];
    el.append("h5").text(`${mm.lab}, month by month`);
    el.append("div").attr("class", "note").text(`${mm.unit}. Each line is one year; shaded months are in the selected season. Hover a month to compare years; its snowfall lights up below.`);
    el.append("div").attr("class", "legend").attr("id", "lg-dl");
    el.append("div").attr("class", "chart").attr("id", "d-line");
    this.lineChart(a.airport);

    el.append("h5").text("Snowfall at its weather station");
    el.append("div").attr("class", "note").text("Inches per month. Blank is not measured, never zero.");
    el.append("div").attr("class", "legend").attr("id", "lg-ds");
    el.append("div").attr("class", "chart").attr("id", "d-snow");
    this.snowChart(a.airport);

    el.append("h5").text("Snowier vs. less snowy year, same month");
    const pr = D.pairs.filter(p => p.airport === a.airport);
    if (pr.length) {
      el.append("div").attr("class", "note").text("Cancelled (% of arrivals). Gap is adjusted for cancellations outside the region (points).");
      const t = el.append("div").style("overflow-x", "auto").append("table").attr("class", "mtbl");
      t.append("tr").html("<th>Month</th><th>Snowier year</th><th>Less snowy</th><th>Cancelled</th><th>Gap</th>");
      pr.forEach(p => t.append("tr").html(`<td>${MON[p.month - 1]}</td><td>${p.year_h} (${f1(p.sh)} in)</td><td>${p.year_l} (${f1(p.sl)} in)</td>` +
        `<td>${pct(p.cr_h, 1)} vs ${pct(p.cr_l, 1)}</td><td style="color:${p.d >= 0 ? C.hotInk : C.cool};font-weight:600">${pts(p.d, 2)}</td>`));
    } else if (a.airport === "MDW") {
      const md = D.story.snowgap.mdw;
      el.append("div").attr("class", "note").html(`<strong>Sensitivity check only, not part of the ranking.</strong> Midway's station does not measure snowfall, so this borrows O'Hare's station (same metro area). Gap is adjusted for the national cancellation rate (points).`);
      const t = el.append("div").style("overflow-x", "auto").append("table").attr("class", "mtbl");
      t.append("tr").html("<th>Month</th><th>Snowier year*</th><th>Less snowy*</th><th>Cancelled</th><th>Gap</th>");
      tab(md.rows).forEach(p => t.append("tr").html(`<td>${MON[p.month - 1]}</td><td>${p.year_h} (${f1(p.sh)} in)</td><td>${p.year_l} (${f1(p.sl)} in)</td>` +
        `<td>${pct(p.cr_h, 1)} vs ${pct(p.cr_l, 1)}</td><td style="color:${p.d >= 0 ? C.hotInk : C.cool};font-weight:600">${pts(p.d, 2)}</td>`));
      el.append("div").attr("class", "note").text(`* O'Hare's snowfall. Median gap ${pts(md.med, 2)} points over ${md.pairs} pairs; higher in the snowier year in ${pct(md.up, 0)} of pairs.`);
    } else {
      el.append("div").attr("class", "note").text(a.gl
        ? "Not enough winter months with measured snowfall and 30+ flights to pair years at this airport."
        : "This same-airport comparison is computed for Great Lakes airports only (the main finding). Use the month-by-month chart above to compare years.");
    }

    el.append("h5").text("Each winter separately (November to March)");
    const ws = this.winters(a.airport);
    const t2 = el.append("div").style("overflow-x", "auto").append("table").attr("class", "mtbl");
    t2.append("tr").html("<th>Winter</th><th>Flights</th><th>Cancelled</th><th>Delayed 15+</th><th>Snow (in)</th>");
    ws.forEach(w => t2.append("tr").html(`<td>${w.lab}</td><td>${fnum(w.s.fl)}</td><td>${w.s.fl ? pct(w.s.cx / w.s.fl, 2) : "n/a"}</td>` +
      `<td>${w.s.fl ? pct(w.s.dl / w.s.fl, 1) : "n/a"}</td><td>${w.sc ? f1(w.sn) + (w.sc < w.n ? "*" : "") : "not measured"}</td>`));
    el.append("div").attr("class", "note").text("2021-22 (Jan to Mar 2022 only) and 2024-25 (Nov to Dec 2024 only) are partial. * snowfall missing for some months.");

    el.append("h5").text("Where its delay minutes were filed");
    el.append("div").attr("class", "note").text(`Minutes per arriving flight, ${this.label()}.`);
    el.append("div").attr("class", "legend").attr("id", "lg-dc");
    el.append("div").attr("class", "chart").attr("id", "d-cause");
    this.causeChart(s);
    if (D.meta.busy.includes(a.airport)) {
      el.append("p").attr("class", "note").style("margin-top", "12px").append("a").attr("href", "#airlines")
        .text(`See each airline at ${a.airport} →`).on("click", ev => { ev.preventDefault(); Airlines.hubOpen(a.airport); });
    }
  },

  series(code) {
    const A = this.A, out = [];
    for (const r of (AMBY.get(code) || [])) {
      const s = addRow(zero(), r, A.ext);
      out.push({ y: r.y, m: r.m, s, v: s.fl ? M[A.meas].f(s) : null, snow: r.snow });
    }
    return out;
  },

  lineChart(code) {
    const A = this.A, mm = M[A.meas], data = this.series(code);
    legend("lg-dl", [...YRS.map(y => ({ lab: String(y), col: YC[y], type: "line", key: y })), { lab: "Fewer than 30 flights", col: C.ink2, type: "hollow dot" }]);
    const m = { t: 8, r: 10, b: 40, l: 46 };
    const f = frame("d-line", 210, m);
    const x = d3.scalePoint().domain(d3.range(1, 13)).range([0, f.w]).padding(0.4);
    const vals = data.filter(d => d.v != null && isFinite(d.v));
    const y = d3.scaleLinear().domain([0, d3.max(vals, d => d.v) * 1.08 || 1]).nice().range([f.h, 0]);
    const ms = new Set(this.months()), st = x.step();
    f.g.append("g").selectAll("rect").data(d3.range(1, 13).filter(k => ms.has(k))).join("rect")
      .attr("x", d => x(d) - st / 2).attr("width", st).attr("y", 0).attr("height", f.h).attr("fill", C.band);
    gridH(f.g, y, f.w, 4);
    f.g.append("g").attr("class", "ax").call(d3.axisLeft(y).ticks(4).tickFormat(mm.tick).tickSize(0).tickPadding(6));
    f.g.append("g").attr("class", "ax").attr("transform", `translate(0,${f.h})`)
      .call(d3.axisBottom(x).tickFormat(d => MON[d - 1][0] + (f.w > 360 ? MON[d - 1].slice(1, 3) : "")).tickSize(0).tickPadding(8));
    axLab(f.g, f.w / 2, f.h + 34, "Month");
    const by = d3.group(vals, d => d.y);
    const ln = d3.line().x(d => x(d.m)).y(d => y(d.v)).defined(d => d.v != null);
    YRS.forEach(yr => {
      const s = (by.get(yr) || []).sort((a, b) => a.m - b.m);
      f.g.append("path").attr("d", ln(s)).attr("fill", "none").attr("stroke", YC[yr]).attr("stroke-width", 2).attr("stroke-linejoin", "round").attr("data-y", yr);
      f.g.append("g").selectAll("circle").data(s).join("circle").attr("class", "pt").attr("data-y", yr)
        .attr("cx", d => x(d.m)).attr("cy", d => y(d.v)).attr("r", 3.6)
        .attr("fill", d => d.s.fl < MIN_FL ? C.surf : YC[yr]).attr("stroke", d => d.s.fl < MIN_FL ? YC[yr] : C.surf).attr("stroke-width", 1.5);
    });
    const gd = f.g.append("line").attr("class", "guide").attr("y1", 0).attr("y2", f.h).style("display", "none");
    const pts_ = f.g.selectAll("circle.pt");
    f.g.append("g").selectAll("rect").data(d3.range(1, 13)).join("rect").attr("class", "hit x")
      .attr("x", m_ => x(m_) - st / 2).attr("width", st).attr("y", 0).attr("height", f.h)
      .on("mouseenter", (ev, m_) => {
        gd.style("display", null).attr("x1", x(m_)).attr("x2", x(m_));
        pts_.attr("r", d => d.m === m_ ? 5.5 : 3.6);
        hl(d3.select("#d-snow"), m_);
        const ys = YRS.map(yr => data.find(d => d.y === yr && d.m === m_));
        tip.show(ev, `<div class="t">${code} &middot; ${MONL[m_ - 1]}, each year</div><div class="sp">${mm.lab} (${mm.unit})</div>` +
          spark(ys.map((d, i) => ({ lab: String(YRS[i]), v: d && d.v != null && isFinite(d.v) ? d.v : null, col: YC[YRS[i]], dim: d && d.s.fl < MIN_FL, none: "no flights" })), mm.fmt) +
          `<div class="sp">Snowfall at its station</div>` +
          ys.map((d, i) => row(String(YRS[i]), !d || d.snow == null ? "not measured" : f1(d.snow) + " in")).join("") +
          `<div class="sp">Arriving flights</div>` + ys.map((d, i) => row(String(YRS[i]), d ? fnum(d.s.fl) : "0")).join("") +
          (ys.some(d => d && d.s.fl < MIN_FL) ? `<div class="m">Pale bar: fewer than 30 flights</div>` : ""));
      })
      .on("mousemove", ev => tip.move(ev))
      .on("mouseleave", () => { gd.style("display", "none"); pts_.attr("r", 3.6); hl(d3.select("#d-snow"), null); tip.hide(); });
    linkLegend("lg-dl", ["#d-line"]);
  },

  snowChart(code) {
    const data = (AMBY.get(code) || []);
    const any = data.some(d => d.snow != null);
    if (!any) {
      d3.select("#d-snow").html("").append("div").attr("class", "note").text("This airport's weather station does not report snowfall, so it is shown as not measured.");
      return;
    }
    legend("lg-ds", [...YRS.map(y => ({ lab: String(y), col: YC[y] })), { lab: "Not measured", col: C.mute, type: "hollow" }]);
    const m = { t: 8, r: 10, b: 40, l: 46 };
    const f = frame("d-snow", 170, m);
    const x = d3.scaleBand().domain(d3.range(1, 13)).range([0, f.w]).padding(0.18);
    const xi = d3.scaleBand().domain(YRS).range([0, x.bandwidth()]).padding(0.08);
    const y = d3.scaleLinear().domain([0, Math.max(4, d3.max(data, d => d.snow || 0))]).nice().range([f.h, 0]);
    gridH(f.g, y, f.w, 4);
    f.g.append("g").attr("class", "ax").call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(6));
    f.g.append("g").attr("class", "ax").attr("transform", `translate(0,${f.h})`)
      .call(d3.axisBottom(x).tickFormat(d => MON[d - 1][0] + (f.w > 360 ? MON[d - 1].slice(1, 3) : "")).tickSize(0).tickPadding(8));
    axLab(f.g, f.w / 2, f.h + 34, "Month");
    axLab(f.g, -36, f.h / 2, "inches", "middle", true);
    const b = f.g.append("g").selectAll("path").data(data.filter(d => d.snow != null)).join("path").attr("data-k", d => d.m)
      .attr("d", d => vbar(x(d.m) + xi(d.y), xi.bandwidth(), y(0), y(d.snow), 2)).attr("fill", d => YC[d.y]);
    hover(b, d3.select("#d-snow"), d => d.m);
    const nm = f.g.append("g").selectAll("rect").data(data.filter(d => d.snow == null)).join("rect").attr("data-k", d => d.m)
      .attr("x", d => x(d.m) + xi(d.y)).attr("width", xi.bandwidth()).attr("y", f.h - 5).attr("height", 5)
      .attr("fill", "none").attr("stroke", C.mute).attr("stroke-width", 1);
    bindTip(b, d => `<div class="t">${code} &middot; ${MONL[d.m - 1]} ${d.y}</div>` + row("Snowfall", f1(d.snow) + " in"));
    bindTip(nm, d => `<div class="t">${code} &middot; ${MONL[d.m - 1]} ${d.y}</div>` + row("Snowfall", "not measured"));
  },

  winters(code) {
    const A = this.A, w = new Map();
    for (const r of (AMBY.get(code) || [])) {
      if (![11, 12, 1, 2, 3].includes(r.m)) continue;
      const y0 = r.m >= 11 ? r.y : r.y - 1;
      if (!w.has(y0)) w.set(y0, { y0, s: zero(), sn: 0, sc: 0, n: 0 });
      const o = w.get(y0);
      addRow(o.s, r, A.ext);
      o.n++;
      if (r.snow != null) { o.sn += r.snow; o.sc++; }
    }
    return [...w.values()].sort((a, b) => a.y0 - b.y0).map(o => ({ ...o, lab: `${o.y0}-${String(o.y0 + 1).slice(2)}` }));
  },

  causeChart(s) {
    const cs = [["la", "Late-arriving aircraft"], ["ca", "Airline (carrier)"], ["nas", "Air traffic system (NAS)"], ["wx", "Severe weather"], ["sec", "Security"]];
    const data = cs.map(([k, lab]) => ({ k, lab, v: s.fl ? s[k] / s.fl : 0 }));
    legend("lg-dc", [{ lab: "Severe weather", col: C.orange }, { lab: "Other causes", col: C.grey }]);
    const m = { t: 2, r: 40, b: 36, l: 156 };
    const f = frame("d-cause", data.length * 24 + m.t + m.b, m);
    const x = d3.scaleLinear().domain([0, d3.max(data, d => d.v) || 1]).nice().range([0, f.w]);
    const y = d3.scaleBand().domain(data.map(d => d.k)).range([0, f.h]).padding(0.25);
    gridV(f.g, x, f.h, 4);
    axisB(f.g, x, f.h, d => d, 4);
    axLab(f.g, f.w / 2, f.h + 30, "Delay minutes per arriving flight");
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "dl").style("font-size", "11.5px")
      .attr("x", -8).attr("y", d => y(d.k) + y.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(d => d.lab);
    const b = f.g.append("g").selectAll("path").data(data).join("path")
      .attr("d", d => hbar(0, x(d.v), y(d.k), y.bandwidth(), 3)).attr("fill", d => d.k === "wx" ? C.orange : C.grey);
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "vl").style("font-size", "11px")
      .attr("x", d => x(d.v) + 4).attr("y", d => y(d.k) + y.bandwidth() / 2).attr("dy", "0.35em").text(d => f1(d.v));
    bindTip(b, d => `<div class="t">${d.lab}</div>` + row("Minutes per arriving flight", d.v.toFixed(2)) + row("Arriving flights", fnum(s.fl)));
  }
};
