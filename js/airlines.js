const AM = {
  cr: { lab: "Cancellations per 1,000 arriving flights", short: "cancellations per 1,000 flights", f: s => s.cx / s.fl * 1000, fmt: v => f1(v), tick: v => v },
  dr: { lab: "Delayed 15+ min (% of arriving flights)", short: "% delayed 15+ min", f: s => s.dl / s.fl, fmt: v => pct(v, 1), tick: v => (v * 100).toFixed(0) + "%" },
  mpd: { lab: "When late, minutes late (per delayed flight, cancellations excluded)", short: "minutes late per delayed flight", f: s => s.mins / s.dl, fmt: v => f1(v) + " min", tick: v => v }
};
const TIER = { legacy: "Legacy", budget: "Budget", regional: "Regional" };
const CN = {
  AA: "American", DL: "Delta", UA: "United", AS: "Alaska", HA: "Hawaiian", WN: "Southwest", B6: "JetBlue",
  NK: "Spirit", F9: "Frontier", G4: "Allegiant", OO: "SkyWest", YX: "Republic", MQ: "Envoy", OH: "PSA",
  "9E": "Endeavor", PT: "Piedmont", YV: "Mesa", QX: "Horizon", C5: "CommuteAir", ZW: "Air Wisconsin", G7: "GoJet"
};
const cname = c => `${CN[c.carrier] || c.name} (${c.carrier})`;
const rkey = c => c.carrier === "DL" || c.carrier === "9E" ? `${c.carrier}|dl9e` : c.carrier;
const rhov = c => c.carrier === "DL" || c.carrier === "9E" ? "dl9e" : c.carrier;

const Airlines = {
  A: { meas: "cr", grp: "all", ext: true, pick: "DL", hub: "MSP", hs: "w" },

  init() {
    const A = this.A;
    d3.select("#al-extn").text(D.meta.totals.ext_cm);
    fillSelect("al-meas", Object.entries(AM).map(([k, v]) => ({ k, lab: v.lab })), A.meas)
      .on("change", e => { A.meas = e.target.value; this.draw(); });
    d3.selectAll("#al-grp button").on("click", e => {
      A.grp = e.currentTarget.dataset.g;
      d3.selectAll("#al-grp button").classed("on", function () { return this.dataset.g === A.grp; });
      this.main();
    });
    d3.select("#al-ext").on("change", e => { A.ext = e.target.checked; this.draw(); });
    fillSelect("al-pick", this.order().map(c => ({ k: c.carrier, lab: cname(c) })), A.pick)
      .on("change", e => { A.pick = e.target.value; this.pickChart(); });
    fillSelect("hub-ap", D.meta.busy.map(k => ({ k, lab: `${k} ${AP.get(k).city}` })), A.hub)
      .on("change", e => { A.hub = e.target.value; this.hubChart(); });
    fillSelect("hub-season", SEAS, A.hs).on("change", e => { A.hs = e.target.value; this.hubChart(); });
    const al = D.story.alaska, rg = D.story.regionals[0], wn = D.story.wn_winter;
    d3.select("#al-notes").html(`<strong>Southwest.</strong> Its pooled winter cancellation rate is ${pct(wn.with, 1)} with December 2022 and ${pct(wn.without, 1)} without it; use the toggle above to see each year without it. ` +
      `<strong>Alaska.</strong> Its winter rate stays high at the airports it shares with Delta (${pct(al[0].as_cr, 2)} vs. ${pct(al[0].other_cr, 2)}) and with United (${pct(al[1].as_cr, 2)} vs. ${pct(al[1].other_cr, 2)}), so it is not only about where it flies. ` +
      `Endeavor cancelled more than Delta in ${pct(rg.up, 0)} of ${rg.am} shared airport-months (${rg.airports} airports, winter, both 30+ flights).`);
    this.draw();
  },

  order() {
    const cs = D.meta.carriers.slice();
    const out = [];
    ["legacy", "budget", "regional"].forEach(t => {
      cs.filter(c => c.tier === t && c.carrier !== "9E").forEach(c => {
        out.push(c);
        if (c.carrier === "DL") out.push({ ...cs.find(x => x.carrier === "9E"), pair: true });
      });
    });
    return out;
  },

  agg(rows, ms, yr) {
    const s = { fl: 0, cx: 0, dl: 0, mins: 0 };
    for (const r of rows) {
      if (!ms.includes(r.month) || r.year !== yr) continue;
      if (!this.A.ext && r.ext) continue;
      s.fl += r.fl; s.cx += r.cx; s.dl += r.dl; s.mins += r.mins;
    }
    return s;
  },

  draw() { this.main(); this.pickChart(); this.hubChart(); this.tierChart(); },

  tierChart() {
    const A = this.A, am = AM[A.meas];
    d3.select("#tier-title").text(`Airline types (secondary view): ${am.short}, winter vs. summer`);
    legend("lg-tier", YRS.map(y => ({ lab: String(y), col: YC[y], type: "dot", key: y })));
    const ts = ["legacy", "budget", "regional"];
    const data = ts.map(t => {
      const rows = D.cm.filter(r => D.meta.carriers.find(c => c.carrier === r.carrier).tier === t);
      const n = D.meta.carriers.filter(c => c.tier === t).length;
      const vals = {};
      [["w", [12, 1, 2]], ["s", [6, 7, 8]]].forEach(([k, ms]) => {
        vals[k] = YRS.map(y => { const s = this.agg(rows, ms, y); return { y, s, v: s.fl ? am.f(s) : null }; });
      });
      return { t, lab: `${TIER[t]} (${n} airlines)`, vals };
    });
    const W = d3.select("#tier").node().clientWidth || 900, stack = W < 640;
    const rh = 34, m = { t: 30, r: 16, b: 46, l: stack ? 92 : 150 };
    const ph = data.length * rh;
    const f = frame("tier", stack ? 2 * (ph + m.t + m.b) : ph + m.t + m.b, m);
    const pw = stack ? f.w : (f.w - 40) / 2;
    const all = data.flatMap(d => [...d.vals.w, ...d.vals.s]).filter(v => v.v != null);
    const x = d3.scaleLinear().domain([0, d3.max(all, v => v.v) * 1.08]).nice().range([0, pw]);
    const y = d3.scaleBand().domain(ts).range([0, ph]);
    [["w", "Winter (Jan, Feb, Dec)"], ["s", "Summer (Jun to Aug)"]].forEach(([k, ttl], i) => {
      const g = f.g.append("g").attr("transform", stack ? `translate(0,${i * (ph + m.t + m.b)})` : `translate(${i * (pw + 40)},0)`);
      g.append("text").attr("class", "dl").attr("y", -12).style("font-weight", 600).text(ttl);
      g.append("g").selectAll("rect").data(data.filter((d, j) => j % 2 === 0)).join("rect")
        .attr("width", pw).attr("y", d => y(d.t)).attr("height", rh).attr("fill", C.zebra);
      gridV(g, x, ph, 5);
      axisB(g, x, ph, am.tick, 5);
      axLab(g, pw / 2, ph + 36, am.lab);
      if (i === 0 || stack) g.append("g").selectAll("text").data(data).join("text").attr("class", "dl").style("font-size", "12px")
        .attr("x", -8).attr("y", d => y(d.t) + rh / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(d => stack ? TIER[d.t] : d.lab);
      g.append("g").selectAll("line").data(data).join("line")
        .attr("y1", d => y(d.t) + rh / 2).attr("y2", d => y(d.t) + rh / 2)
        .attr("x1", d => x(d3.min(d.vals[k], v => v.v))).attr("x2", d => x(d3.max(d.vals[k], v => v.v)))
        .attr("stroke", C.grey).attr("stroke-width", 3).attr("stroke-linecap", "round");
      const dots = data.flatMap(d => d.vals[k].map(v => ({ ...v, d, k })));
      const p = g.append("g").selectAll("circle").data(dots).join("circle")
        .attr("cx", v => x(v.v)).attr("cy", v => y(v.d.t) + rh / 2).attr("r", 6).attr("data-y", v => v.y)
        .attr("fill", v => YC[v.y]).attr("stroke", C.surf).attr("stroke-width", 2);
      bindTip(p, v => `<div class="t">${v.d.lab} &middot; ${v.y}</div><div class="m" style="margin:0 0 4px">${ttl}${A.ext ? "" : ", extreme airline-months left out"}</div>` +
        row("Arriving flights", fnum(v.s.fl)) + row("Cancellations per 1,000", f1(v.s.cx / v.s.fl * 1000)) +
        row("Delayed 15+ min", pct(v.s.dl / v.s.fl, 1)) + row("When late, minutes late", f1(v.s.mins / v.s.dl)) +
        `<div class="m">Groups are not independent: regionals fly for legacy airlines.</div>`);
    });
    linkLegend("lg-tier", ["#tier"]);
  },

  main() {
    const A = this.A, am = AM[A.meas];
    d3.select("#al-title").text(`${am.lab}, winter vs. summer, by year`);
    legend("lg-al", [...YRS.map(y => ({ lab: String(y), col: YC[y], type: "dot", key: y })),
    { lab: "Fewer than 30 flights", col: C.ink2, type: "hollow dot" }, { lab: "Range across the 3 years", col: C.grey, type: "line" }]);
    let cs = this.order();
    if (A.grp === "main") cs = cs.filter(c => c.tier !== "regional" || c.pair);
    if (A.grp === "regional") cs = cs.filter(c => c.tier === "regional");
    const data = cs.map(c => {
      const rows = CMBY.get(c.carrier) || [];
      const vals = {};
      [["w", [12, 1, 2]], ["s", [6, 7, 8]]].forEach(([k, ms]) => {
        vals[k] = YRS.map(y => { const s = this.agg(rows, ms, y); return { y, s, v: s.fl ? am.f(s) : null }; });
      });
      return { c, vals };
    });
    const el = d3.select("#al");
    const W = el.node().clientWidth || 900, stack = W < 640;
    const rh = 24, m = { t: 30, r: 16, b: 46, l: stack ? 70 : 168 };
    const ph = data.length * rh;
    const H = stack ? 2 * ph + m.t * 2 + m.b * 2 : ph + m.t + m.b;
    const f = frame("al", H, m);
    const pw = stack ? f.w : (f.w - 40) / 2;
    const all = data.flatMap(d => [...d.vals.w, ...d.vals.s]).filter(v => v.v != null && v.s.fl >= MIN_FL);
    const x = d3.scaleLinear().domain([0, d3.max(all, v => v.v) * 1.05]).nice().range([0, pw]);
    const y = d3.scaleBand().domain(data.map(d => d.c.carrier)).range([0, ph]).padding(0);
    [["w", "Winter (Jan, Feb, Dec)"], ["s", "Summer (Jun to Aug)"]].forEach(([k, ttl], i) => {
      const g = f.g.append("g").attr("transform", stack ? `translate(0,${i * (ph + m.t + m.b)})` : `translate(${i * (pw + 40)},0)`);
      g.append("text").attr("class", "dl").attr("y", -12).style("font-weight", 600).text(ttl);
      g.append("g").selectAll("rect").data(data.filter((d, j) => j % 2 === 0)).join("rect")
        .attr("x", 0).attr("width", pw).attr("y", d => y(d.c.carrier)).attr("height", rh).attr("fill", C.zebra);
      gridV(g, x, ph, 5);
      axisB(g, x, ph, am.tick, 5);
      axLab(g, pw / 2, ph + 36, am.lab);
      if (i === 0 || stack) {
        const lb = g.append("g").selectAll("text").data(data).join("text").attr("class", "dl")
          .attr("x", -8).attr("y", d => y(d.c.carrier) + rh / 2).attr("dy", "0.35em").attr("text-anchor", "end")
          .style("font-size", "12px").style("font-weight", d => d.c.carrier === "DL" || d.c.pair ? 600 : 400).attr("data-k", d => rkey(d.c));
        lb.text(d => {
          const t = stack ? d.c.carrier : cname(d.c);
          return d.c.pair ? `↳ ${t}` : t;
        });
        const grp = d => d.c.pair ? "legacy" : d.c.tier;
        const tierStart = data.filter((d, j) => j === 0 || grp(data[j - 1]) !== grp(d));
        g.append("g").selectAll("line").data(tierStart.filter((d, j) => j > 0)).join("line")
          .attr("x1", stack ? -m.l + 4 : -m.l + 4).attr("x2", pw).attr("stroke-dasharray", "2 3").attr("y1", d => y(d.c.carrier)).attr("y2", d => y(d.c.carrier)).attr("stroke", C.line);
        if (!stack) g.append("g").selectAll("text").data(tierStart).join("text").attr("class", "vl")
          .attr("x", -m.l + 4).attr("y", d => y(d.c.carrier) + rh / 2).attr("dy", "0.35em").style("font-size", "10.5px").style("text-transform", "uppercase").style("letter-spacing", ".06em")
          .text(d => TIER[d.c.tier]);
      }
      const rg = g.append("g").selectAll("line").data(data).join("line")
        .attr("y1", d => y(d.c.carrier) + rh / 2).attr("y2", d => y(d.c.carrier) + rh / 2)
        .attr("x1", d => x(d3.min(d.vals[k], v => v.v) || 0)).attr("x2", d => x(d3.max(d.vals[k], v => v.v) || 0))
        .attr("stroke", C.grey).attr("stroke-width", 3).attr("stroke-linecap", "round").attr("data-k", d => rkey(d.c));
      const rh_ = g.append("g").selectAll("rect").data(data).join("rect").attr("class", "hit")
        .attr("x", i === 0 && !stack ? -m.l : 0).attr("width", i === 0 && !stack ? pw + m.l : pw).attr("y", d => y(d.c.carrier)).attr("height", rh);
      hover(rh_, f.g, d => rhov(d.c));
      const dots = data.flatMap(d => d.vals[k].filter(v => v.v != null).map(v => ({ ...v, c: d.c, k, other: d.vals[k === "w" ? "s" : "w"].find(o => o.y === v.y) })));
      const p = g.append("g").selectAll("circle").data(dots).join("circle").attr("data-k", d => rkey(d.c)).attr("data-y", d => d.y)
        .attr("cx", d => x(d.v)).attr("cy", d => y(d.c.carrier) + rh / 2).attr("r", 5.5)
        .attr("fill", d => d.s.fl < MIN_FL ? C.surf : YC[d.y]).attr("stroke", d => d.s.fl < MIN_FL ? YC[d.y] : C.surf).attr("stroke-width", 2);
      bindTip(p, d => this.tipHtml(d));
      hover(p, f.g, d => rhov(d.c));
      if (k === "w" && A.ext && A.meas === "cr") {
        const wn = dots.find(d => d.c.carrier === "WN" && d.y === 2022);
        if (wn) g.append("text").attr("class", "vl").attr("x", x(wn.v) - 9).attr("y", y("WN") + rh / 2).attr("dy", "0.35em")
          .attr("text-anchor", "end").style("font-size", "11px").style("fill", C.ink)
          .style("paint-order", "stroke").style("stroke", C.surf).style("stroke-width", 4).style("pointer-events", "none")
          .attr("data-k", "WN").attr("data-y", 2022).text("2022 incl. Dec meltdown");
      }
    });
    linkLegend("lg-al", ["#al"]);
  },

  tipHtml(d) {
    const am = AM[this.A.meas], s = d.s, o = d.other;
    const sn = d.k === "w" ? "Winter (Jan, Feb, Dec)" : "Summer (Jun to Aug)";
    let gap = "";
    if (o && o.s.fl && s.fl) {
      const g = (s.cx / s.fl - o.s.cx / o.s.fl) * 1000;
      gap = `<div class="m">${Math.abs(g).toFixed(1)} ${g >= 0 ? "more" : "fewer"} cancellations per 1,000 flights than in ${d.k === "w" ? "summer" : "winter"} ${d.y}</div>`;
    }
    return `<div class="t">${cname(d.c)} &middot; ${d.y}</div><div class="m" style="margin:0 0 4px">${sn}${this.A.ext ? "" : ", extreme airline-months left out"}</div>` +
      row("Arriving flights", fnum(s.fl)) + row("Cancellations per 1,000", f1(s.cx / s.fl * 1000)) +
      row("Delayed 15+ min", pct(s.dl / s.fl, 1)) + row("When late, minutes late", s.dl ? f1(s.mins / s.dl) : "n/a") + gap +
      (s.fl < MIN_FL ? `<div class="m">Fewer than 30 flights: not reliable</div>` : "") +
      (d.c.carrier === "DL" ? `<div class="m">Delta mainline only; see the Endeavor row below it.</div>` : "");
  },

  pickChart() {
    const A = this.A, am = AM[A.meas], c = D.meta.carriers.find(x => x.carrier === A.pick);
    d3.select("#al2-title").text(`${cname(c)}: ${am.short}, month by month`);
    legend("lg-al2", [...YRS.map(y => ({ lab: String(y), col: YC[y], type: "line", key: y })), { lab: "Extreme airline-month", col: C.ink, type: "hollow dot" }]);
    const rows = (CMBY.get(A.pick) || []).filter(r => A.ext || !r.ext).map(r => ({ ...r, v: r.fl ? am.f(r) : null }));
    const m = { t: 10, r: 14, b: 42, l: 50 };
    const f = frame("al2", 270, m);
    const x = d3.scalePoint().domain(d3.range(1, 13)).range([0, f.w]).padding(0.4);
    const y = d3.scaleLinear().domain([0, d3.max(rows, r => r.v) * 1.08 || 1]).nice().range([f.h, 0]);
    gridH(f.g, y, f.w, 5);
    f.g.append("g").attr("class", "ax").call(d3.axisLeft(y).ticks(5).tickFormat(am.tick).tickSize(0).tickPadding(6));
    f.g.append("g").attr("class", "ax").attr("transform", `translate(0,${f.h})`)
      .call(d3.axisBottom(x).tickFormat(d => MON[d - 1]).tickSize(0).tickPadding(8));
    axLab(f.g, f.w / 2, f.h + 36, "Month");
    axLab(f.g, -40, f.h / 2, am.short, "middle", true);
    const ln = d3.line().x(d => x(d.month)).y(d => y(d.v)).defined(d => d.v != null);
    YRS.forEach(yr => {
      const s = rows.filter(r => r.year === yr).sort((a, b) => a.month - b.month);
      f.g.append("path").attr("d", ln(s)).attr("fill", "none").attr("stroke", YC[yr]).attr("stroke-width", 2).attr("data-y", yr);
      f.g.append("g").selectAll("circle").data(s).join("circle").attr("class", "pt").attr("data-y", yr)
        .attr("cx", d => x(d.month)).attr("cy", d => y(d.v)).attr("r", d => d.ext ? 6 : 3.6)
        .attr("fill", d => d.ext ? C.surf : YC[yr]).attr("stroke", d => d.ext ? C.ink : C.surf).attr("stroke-width", d => d.ext ? 2 : 1.5);
    });
    const st = x.step(), pr = (d, on) => d.ext ? 6 : on ? 5.5 : 3.6;
    const gd = f.g.append("line").attr("class", "guide").attr("y1", 0).attr("y2", f.h).style("display", "none");
    const pts_ = f.g.selectAll("circle.pt");
    f.g.append("g").selectAll("rect").data(d3.range(1, 13)).join("rect").attr("class", "hit x")
      .attr("x", m_ => x(m_) - st / 2).attr("width", st).attr("y", 0).attr("height", f.h)
      .on("mouseenter", (ev, m_) => {
        gd.style("display", null).attr("x1", x(m_)).attr("x2", x(m_));
        pts_.attr("r", d => pr(d, d.month === m_));
        const ys = YRS.map(yr => rows.find(r => r.year === yr && r.month === m_));
        tip.show(ev, `<div class="t">${cname(c)} &middot; ${MONL[m_ - 1]}, each year</div><div class="sp">${am.lab}</div>` +
          spark(ys.map((d, i) => ({ lab: String(YRS[i]), v: d && d.v != null ? d.v : null, col: YC[YRS[i]], none: A.ext ? "no flights" : "left out or none" })), am.fmt, { vw: 64 }) +
          `<div class="sp">Arriving flights</div>` + ys.map((d, i) => row(String(YRS[i]), d ? fnum(d.fl) + (d.ext ? " (extreme)" : "") : "n/a")).join("") +
          (ys.some(d => d && d.ext) ? `<div class="m">Extreme = flagged as an extreme month for this airline</div>` : ""));
      })
      .on("mousemove", ev => tip.move(ev))
      .on("mouseleave", () => { gd.style("display", "none"); pts_.attr("r", d => pr(d, false)); tip.hide(); });
    linkLegend("lg-al2", ["#al2"]);
  },

  hubOpen(code) {
    this.A.hub = code;
    d3.select("#hub-ap").property("value", code);
    this.hubChart();
    document.getElementById("hub-title").scrollIntoView({ behavior: "smooth", block: "center" });
  },

  hubChart() {
    const A = this.A, am = AM[A.meas], ms = seas(A.hs).m;
    d3.select("#hub-title").text(`Airlines at ${A.hub} ${AP.get(A.hub).city}: ${am.short}`);
    legend("lg-hub", [...YRS.map(y => ({ lab: String(y), col: YC[y], type: "dot", key: y })), { lab: "Fewer than 30 flights", col: C.ink2, type: "hollow dot" }]);
    const rows = D.aam.filter(r => r.airport === A.hub && (A.ext || !r.ext) && ms.includes(r.month));
    const by = d3.group(rows, r => r.carrier);
    const data = [...by].map(([c, rs]) => {
      const vals = YRS.map(y => {
        const s = { fl: 0, cx: 0, dl: 0, mins: 0 };
        rs.filter(r => r.year === y).forEach(r => { s.fl += r.fl; s.cx += r.cx; s.dl += r.dl; s.mins += r.mins; });
        return { y, s, v: s.fl ? am.f(s) : null };
      });
      return { c: D.meta.carriers.find(x => x.carrier === c), vals, fl: d3.sum(vals, v => v.s.fl) };
    }).filter(d => d.fl > 0).sort((a, b) => b.fl - a.fl);
    const rh = 24, m = { t: 6, r: 16, b: 46, l: 130 };
    const f = frame("hub", data.length * rh + m.t + m.b, m);
    if (!data.length) return;
    const vs = data.flatMap(d => d.vals).filter(v => v.v != null && v.s.fl >= MIN_FL);
    const x = d3.scaleLinear().domain([0, (d3.max(vs, v => v.v) || 1) * 1.05]).nice().range([0, f.w]);
    const y = d3.scaleBand().domain(data.map(d => d.c.carrier)).range([0, f.h]);
    f.g.append("g").selectAll("rect").data(data.filter((d, j) => j % 2 === 0)).join("rect")
      .attr("x", 0).attr("width", f.w).attr("y", d => y(d.c.carrier)).attr("height", rh).attr("fill", C.zebra);
    gridV(f.g, x, f.h, 5);
    axisB(f.g, x, f.h, am.tick, 5);
    axLab(f.g, f.w / 2, f.h + 36, `${am.lab}, ${seas(A.hs).lab}`);
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "dl").style("font-size", "12px")
      .attr("x", -8).attr("y", d => y(d.c.carrier) + rh / 2).attr("dy", "0.35em").attr("text-anchor", "end")
      .attr("data-k", d => d.c.carrier).text(d => cname(d.c));
    f.g.append("g").selectAll("line").data(data).join("line").attr("data-k", d => d.c.carrier)
      .attr("y1", d => y(d.c.carrier) + rh / 2).attr("y2", d => y(d.c.carrier) + rh / 2)
      .attr("x1", d => x(d3.min(d.vals.filter(v => v.v != null), v => v.v) || 0)).attr("x2", d => x(d3.max(d.vals.filter(v => v.v != null), v => v.v) || 0))
      .attr("stroke", C.grey).attr("stroke-width", 3).attr("stroke-linecap", "round");
    const hr = f.g.append("g").selectAll("rect").data(data).join("rect").attr("class", "hit")
      .attr("x", -m.l).attr("width", f.w + m.l).attr("y", d => y(d.c.carrier)).attr("height", rh);
    hover(hr, f.g, d => d.c.carrier);
    const dots = data.flatMap(d => d.vals.filter(v => v.v != null).map(v => ({ ...v, c: d.c })));
    const p = f.g.append("g").selectAll("circle").data(dots).join("circle").attr("data-k", d => d.c.carrier).attr("data-y", d => d.y)
      .attr("cx", d => x(d.v)).attr("cy", d => y(d.c.carrier) + rh / 2).attr("r", 5)
      .attr("fill", d => d.s.fl < MIN_FL ? C.surf : YC[d.y]).attr("stroke", d => d.s.fl < MIN_FL ? YC[d.y] : C.surf).attr("stroke-width", 2);
    bindTip(p, d => `<div class="t">${cname(d.c)} at ${A.hub} &middot; ${d.y}</div><div class="m" style="margin:0 0 4px">${seas(A.hs).lab}</div>` +
      row("Arriving flights", fnum(d.s.fl)) + row("Cancellations per 1,000", f1(d.s.cx / d.s.fl * 1000)) +
      row("Delayed 15+ min", pct(d.s.dl / d.s.fl, 1)) + row("When late, minutes late", d.s.dl ? f1(d.s.mins / d.s.dl) : "n/a") +
      (d.s.fl < MIN_FL ? `<div class="m">Fewer than 30 flights: not reliable</div>` : ""));
    hover(p, f.g, d => d.c.carrier);
    linkLegend("lg-hub", ["#hub"]);
  }
};
