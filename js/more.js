const More = {
  H: { set: "hubs", year: "all", meas: "cr" },
  HUBS: ["MSP", "ORD", "DEN", "DTW", "DFW", "ATL"],

  init() {
    const H = this.H;
    d3.select("#hm-set").on("change", e => { H.set = e.target.value; this.heat(); });
    fillSelect("hm-year", [{ k: "all", lab: "2022 to 2024 pooled" }, ...YRS.map(y => ({ k: String(y), lab: String(y) }))], H.year)
      .on("change", e => { H.year = e.target.value; this.heat(); });
    fillSelect("hm-meas", [{ k: "cr", lab: "Cancelled" }, { k: "dr", lab: "Delayed 15+ min" }], H.meas)
      .on("change", e => { H.meas = e.target.value; this.heat(); });
    d3.select("#tr-ext").on("change", () => this.trend());
    this.draw();
  },
  draw() { this.heat(); this.funnel(); this.trend(); },

  heat() {
    const H = this.H, mm = M[H.meas];
    const aps = H.set === "hubs" ? this.HUBS
      : D.meta.airports.filter(a => a.gl).sort((a, b) => b.fl - a.fl).slice(0, 10).map(a => a.airport);
    const yr = H.year === "all" ? null : +H.year;
    d3.select("#hm-title").text(`${mm.lab} (${mm.unit}) by month, ${yr || "2022 to 2024 pooled"}`);
    const cells = [];
    aps.forEach(ap => d3.range(1, 13).forEach(m => {
      const s = zero();
      (AMBY.get(ap) || []).forEach(r => { if (r.m === m && (!yr || r.y === yr)) addRow(s, r, true); });
      cells.push({ ap, m, s, v: s.fl ? mm.f(s) : null });
    }));
    const col = d3.scaleThreshold().domain(mm.th).range(RAMP);
    legend("lg-hm", [{ ramp: `${mm.lab} (${mm.unit})`, cols: RAMP, labs: [...mm.th.map(mm.tick), ""] }, { lab: `Fewer than ${MIN_FL} flights`, col: C.pale }]);
    const m = { t: 4, r: 4, b: 40, l: 150 };
    const f = frame("hm", aps.length * 34 + m.t + m.b, m);
    const x = d3.scaleBand().domain(d3.range(1, 13)).range([0, f.w]).padding(0.06);
    const y = d3.scaleBand().domain(aps).range([0, f.h]).padding(0.08);
    const xa = f.g.append("g").attr("class", "ax").attr("transform", `translate(0,${f.h})`)
      .call(d3.axisBottom(x).tickFormat(d => f.w > 520 ? MON[d - 1] : MON[d - 1][0]).tickSize(0).tickPadding(8));
    axLab(f.g, f.w / 2, f.h + 34, "Month");
    const yl = f.g.append("g").selectAll("text").data(aps).join("text").attr("class", "dl").style("font-size", "12px")
      .attr("x", -8).attr("y", d => y(d) + y.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end")
      .text(d => `${d} ${AP.get(d).city}`.slice(0, 22));
    const c = f.g.append("g").selectAll("rect").data(cells).join("rect").attr("class", "cell")
      .attr("x", d => x(d.m)).attr("y", d => y(d.ap)).attr("width", x.bandwidth()).attr("height", y.bandwidth()).attr("rx", 3)
      .attr("fill", d => d.v == null || d.s.fl < MIN_FL ? C.pale : col(d.v));
    const ct = f.g.append("g").selectAll("text").data(x.bandwidth() > 34 ? cells.filter(d => d.v != null) : []).join("text")
      .attr("x", d => x(d.m) + x.bandwidth() / 2).attr("y", d => y(d.ap) + y.bandwidth() / 2).attr("dy", "0.35em")
      .attr("text-anchor", "middle").style("font-size", "11px").style("pointer-events", "none").style("font-variant-numeric", "tabular-nums")
      .style("fill", d => RAMP.indexOf(col(d.v)) >= 4 ? C.hiText : C.ink)
      .text(d => H.meas === "cr" ? (d.v * 100).toFixed(1) : (d.v * 100).toFixed(0));
    const byYr = (ap, m_) => YRS.map(y_ => {
      const s_ = zero();
      (AMBY.get(ap) || []).forEach(r => { if (r.m === m_ && r.y === y_) addRow(s_, r, true); });
      return { y: y_, s: s_, v: s_.fl ? mm.f(s_) : null };
    });
    bindTip(c, d => `<div class="t">${d.ap} &middot; ${MONL[d.m - 1]} ${yr || "2022 to 2024"}</div>` + row("Arriving flights", fnum(d.s.fl)) +
      row("Cancelled", pct(d.s.cx / d.s.fl, 2)) + row("Delayed 15+ min", pct(d.s.dl / d.s.fl, 1)) +
      row("When late, minutes late", d.s.dl ? f1(d.s.mins / d.s.dl) : "n/a") +
      `<div class="sp">${MONL[d.m - 1]} at ${d.ap}, each year (${mm.lab.toLowerCase()})</div>` +
      spark(byYr(d.ap, d.m).map(o => ({ lab: String(o.y), v: o.v, col: YC[o.y], hi: o.y === yr, none: "no flights" })), v => pct(v, H.meas === "cr" ? 2 : 1)) +
      `<div class="m">All airlines. Click to open this airport.</div>`);
    c.on("click", (ev, d) => Airports.open(d.ap))
      .on("mouseenter.x", (ev, d) => {
        c.classed("soft", o => o.ap !== d.ap && o.m !== d.m);
        ct.classed("soft", o => o.ap !== d.ap && o.m !== d.m);
        yl.classed("bold", a => a === d.ap);
        xa.selectAll(".tick text").classed("bold", m_ => m_ === d.m);
      })
      .on("mouseleave.x", () => { c.classed("soft", false); ct.classed("soft", false); yl.classed("bold", false); xa.selectAll(".tick text").classed("bold", false); });
  },

  funnel() {
    const t = D.meta.totals, data = D.meta.airports;
    legend("lg-fn", [
      { lab: "Worse than its airlines predict", col: C.orange, type: "dot" },
      { lab: "Better than its airlines predict", col: C.blue, type: "dot" },
      { lab: "Within limits", col: C.grey, type: "dot" },
      { lab: "99.8% limits (allowing for normal spread)", col: C.band }
    ]);
    const m = { t: 10, r: 20, b: 46, l: 58 };
    const W = d3.select("#fn").node().clientWidth || 900;
    const f = frame("fn", Math.min(460, Math.max(320, W * 0.48)), m);
    const x = d3.scaleLog().domain([d3.min(data, d => d.fl) * 0.8, d3.max(data, d => d.fl) * 1.25]).range([0, f.w]);
    const y = d3.scaleLinear().domain([-0.2, 0.2]).range([f.h, 0]);
    const lim = fl => 3.09 * Math.sqrt(t.phi) * Math.sqrt(t.nat_dr * (1 - t.nat_dr) / fl);
    const xs = d3.range(0, 101).map(i => x.invert(f.w * i / 100));
    f.g.append("path").attr("fill", C.band)
      .attr("d", d3.area().x(d => x(d)).y0(d => y(Math.max(-0.2, -lim(d)))).y1(d => y(Math.min(0.2, lim(d))))(xs));
    gridH(f.g, y, f.w, 8);
    f.g.append("line").attr("x1", 0).attr("x2", f.w).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", C.ink2);
    f.g.append("g").attr("class", "ax").attr("transform", `translate(0,${f.h})`)
      .call(d3.axisBottom(x).tickValues([100, 1000, 10000, 100000, 1000000].filter(v => v >= x.domain()[0] && v <= x.domain()[1]))
        .tickFormat(f.w < 420 ? d3.format("~s") : d3.format(",")).tickSize(0).tickPadding(8));
    f.g.append("g").attr("class", "ax").call(d3.axisLeft(y).ticks(8).tickFormat(d => (d > 0 ? "+" : "") + (d * 100).toFixed(0)).tickSize(0).tickPadding(6));
    axLab(f.g, f.w / 2, f.h + 38, "Arriving flights, 2022 to 2024 (log scale)");
    axLab(f.g, -42, f.h / 2, "Delay rate minus expected (points)", "middle", true);
    const cl = d => d.out === "worse" ? C.orange : d.out === "better" ? C.blue : C.grey;
    const ord = data.slice().sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0));
    const p = f.g.append("g").selectAll("circle").data(ord).join("circle")
      .attr("cx", d => x(d.fl)).attr("cy", d => y(Math.max(-0.2, Math.min(0.2, d.excess))))
      .attr("r", d => d.out ? 5 : 3.5).attr("fill", cl).attr("stroke", C.surf).attr("stroke-width", d => d.out ? 1.5 : 0.5)
      .attr("opacity", d => d.out ? 1 : 0.75).style("cursor", "pointer");
    p.style("pointer-events", "none");
    const cy = d => y(Math.max(-0.2, Math.min(0.2, d.excess)));
    const dl = d3.Delaunay.from(ord, d => x(d.fl), cy);
    const stk = f.g.append("line").attr("class", "stick").style("display", "none");
    const lm = f.g.append("g").style("display", "none");
    const l1 = lm.append("line").attr("class", "lim"), l2 = lm.append("line").attr("class", "lim");
    const rg = f.g.append("circle").attr("class", "ring").style("display", "none");
    let cur = null;
    const off = () => { cur = null; stk.style("display", "none"); lm.style("display", "none"); rg.style("display", "none"); p.classed("soft", false); tip.hide(); };
    f.g.append("rect").attr("class", "hit x").attr("width", f.w).attr("height", f.h)
      .on("mousemove", ev => {
        const [mx, my] = d3.pointer(ev);
        const i = dl.find(mx, my), d = ord[i];
        if (Math.hypot(x(d.fl) - mx, cy(d) - my) > 28) return off();
        if (d !== cur) {
          cur = d;
          const px = x(d.fl), lv = lim(d.fl);
          stk.style("display", null).attr("x1", px).attr("x2", px).attr("y1", y(0)).attr("y2", cy(d));
          lm.style("display", null);
          l1.attr("x1", px - 8).attr("x2", px + 8).attr("y1", y(Math.min(0.2, lv))).attr("y2", y(Math.min(0.2, lv)));
          l2.attr("x1", px - 8).attr("x2", px + 8).attr("y1", y(Math.max(-0.2, -lv))).attr("y2", y(Math.max(-0.2, -lv)));
          rg.style("display", null).attr("cx", px).attr("cy", cy(d)).attr("r", (d.out ? 5 : 3.5) + 4);
          p.classed("soft", o => o !== d);
          tip.show(ev, `<div class="t">${d.airport} &middot; ${d.city}, ${d.state}</div>` + row("Arriving flights", fnum(d.fl)) +
            row("Delayed 15+ min", pct(d.dr, 1)) + row("Expected from its airlines", pct(d.exp, 1)) +
            row("Difference", pts(d.excess, 1) + " pts") + row("Limits at this volume", "\u00b1" + (lv * 100).toFixed(1) + " pts") +
            row("Top airline share", `${d.top_carrier} ${pct(d.top_share, 0)}`) +
            `<div class="m">${d.out === "worse" ? "Worse than its airlines predict" : d.out === "better" ? "Better than its airlines predict" : "Within the limits"}. ` +
            `The line shows its gap from 0; the short ticks mark the limits for an airport this size. Click to open it.</div>`);
        } else tip.move(ev);
      })
      .on("mouseleave", off)
      .on("click", () => { if (cur) Airports.open(cur.airport); });
    const lab = data.filter(d => ["ASE", "PGD", "SLC", "ATL", "EWR", "SFO", "OGG", "PBI"].includes(d.airport));
    f.g.append("g").selectAll("text").data(lab).join("text").attr("class", "dl").style("font-size", "11.5px")
      .style("paint-order", "stroke").style("stroke", C.surf).style("stroke-width", 3).style("pointer-events", "none")
      .attr("x", d => x(d.fl) + 7).attr("y", d => y(d.excess) + (d.airport === "EWR" ? 14 : d.excess > 0 ? -4 : 12)).text(d => d.airport);
    const nw = data.filter(d => d.out === "worse").length, nb = data.filter(d => d.out === "better").length;
    f.g.append("text").attr("class", "vl").attr("x", f.w).attr("y", 12).attr("text-anchor", "end")
      .text(f.w < 420 ? `${nw} worse, ${nb} better, of ${data.length}` : `${nw} worse and ${nb} better than their airlines predict, of ${data.length} airports`);
  },

  trend() {
    const ext = d3.select("#tr-ext").property("checked");
    const by = d3.rollup(D.am, rs => rs.reduce((s, r) => addRow(s, r, ext), zero()), r => r.y * 100 + r.m);
    const data = [...by].map(([k, s]) => ({ d: new Date(Math.floor(k / 100), k % 100 - 1, 1), s })).sort((a, b) => a.d - b.d);
    legend("lg-tr", [{ lab: "Cancelled (% of arriving flights)", col: C.hot, type: "line" }, { lab: "Delayed 15+ min (% of arriving flights)", col: C.amber, type: "line" },
    { lab: "Delay minutes per arriving flight", col: C.cool, type: "line" }]);
    const mpf = { f: s => s.mins / s.fl };
    const sync = [];
    const showAll = (d, ev) => {
      sync.forEach(fn => fn(d));
      const same = data.filter(o => o.d.getMonth() === d.d.getMonth());
      tip.show(ev, `<div class="t">${MONL[d.d.getMonth()]} ${d.d.getFullYear()}</div>` + row("Arriving flights", fnum(d.s.fl)) +
        row("Cancelled", pct(d.s.cx / d.s.fl, 2)) + row("Delayed 15+ min", pct(d.s.dl / d.s.fl, 1)) + row("Delay minutes per flight", f1(d.s.mins / d.s.fl)) +
        `<div class="sp">Cancelled in ${MONL[d.d.getMonth()]}, each year</div>` +
        spark(same.map(o => ({ lab: String(o.d.getFullYear()), v: o.s.cx / o.s.fl, col: YC[o.d.getFullYear()], hi: o === d })), v => pct(v, 2)));
    };
    [["tr1", "cr", C.hot, "Cancelled (%)"], ["tr2", "dr", C.amber, "Delayed 15+ min (%)"], ["tr3", "mpf", C.cool, "Delay minutes per flight"]].forEach(([id, k, col, lab]) => {
      const mm = k === "mpf" ? mpf : M[k], tf = k === "mpf" ? (d => d) : (d => (d * 100).toFixed(0) + "%");
      const m = { t: 24, r: 12, b: 40, l: 44 };
      const f = frame(id, 240, m);
      const x = d3.scaleTime().domain(d3.extent(data, d => d.d)).range([0, f.w]);
      const y = d3.scaleLinear().domain([0, d3.max(data, d => mm.f(d.s)) * 1.1]).nice().range([f.h, 0]);
      gridH(f.g, y, f.w, 4);
      f.g.append("text").attr("class", "dl").attr("y", -10).style("font-weight", 600).text(lab);
      f.g.append("g").attr("class", "ax").call(d3.axisLeft(y).ticks(4).tickFormat(tf).tickSize(0).tickPadding(6));
      f.g.append("g").attr("class", "ax").attr("transform", `translate(0,${f.h})`)
        .call(d3.axisBottom(x).ticks(d3.timeYear.every(1)).tickFormat(d3.timeFormat("%Y")).tickSize(0).tickPadding(8));
      axLab(f.g, f.w / 2, f.h + 34, "Month (January 2022 to December 2024)");
      f.g.append("path").attr("d", d3.line().x(d => x(d.d)).y(d => y(mm.f(d.s)))(data))
        .attr("fill", "none").attr("stroke", col).attr("stroke-width", 2).attr("stroke-linejoin", "round");
      const vl = f.g.append("line").attr("class", "guide").attr("y1", 0).attr("y2", f.h).style("display", "none");
      const vt = f.g.append("text").attr("class", "vl").style("font-weight", 700).style("fill", C.ink).style("paint-order", "stroke").style("stroke", C.surf).style("stroke-width", 4).style("display", "none");
      const hp = f.g.append("circle").attr("r", 4.5).attr("fill", col).attr("stroke", C.surf).attr("stroke-width", 2).style("display", "none");
      sync.push(d => {
        const on = d != null;
        [hp, vl, vt].forEach(e => e.style("display", on ? null : "none"));
        if (!on) return;
        const v = mm.f(d.s), px = x(d.d);
        hp.attr("cx", px).attr("cy", y(v));
        vl.attr("x1", px).attr("x2", px);
        const rt = px > f.w * 0.7;
        vt.attr("x", px + (rt ? -8 : 8)).attr("y", Math.max(12, y(v) - 8)).attr("text-anchor", rt ? "end" : "start").text(k === "mpf" ? f1(v) + " min" : pct(v, 1));
      });
      const bis = d3.bisector(d => d.d).center;
      f.g.append("rect").attr("class", "hit x").attr("width", f.w).attr("height", f.h)
        .on("mousemove", ev => showAll(data[bis(data, x.invert(d3.pointer(ev)[0]))], ev))
        .on("mouseleave", () => { sync.forEach(fn => fn(null)); tip.hide(); });
    });
  }
};
