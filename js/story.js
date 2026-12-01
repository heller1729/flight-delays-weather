const Story = {
  init() {
    d3.select("#s2-jan").on("change", () => this.s2());
    d3.select("#s4-ext").on("change", () => this.s4());
    const m = D.story.snowgap.mdw;
    d3.select("#s3-mdw").html(`Chicago Midway (MDW) has no snowfall reading, so it is not ranked. As a labeled sensitivity check only, using O'Hare's snowfall gives a median adjusted gap of ${pts(m.med, 2)} points over ${m.pairs} pairs (<a href="#airports" id="mdw-link">see the MDW pairs</a>). ${D.story.snowgap.no_snow.length} of ${D.story.snowgap.region_airports} Great Lakes airports have no winter snowfall reading at all.`);
    d3.select("#mdw-link").on("click", ev => { ev.preventDefault(); Airports.open("MDW"); });
    this.draw();
  },
  draw() { this.s1(); this.s2(); this.s3(); this.s3b(); this.s4(); },

  s1() {
    const cz = D.meta.totals.causes;
    const nm = { late_aircraft: "Late-arriving aircraft", carrier: "Airline (carrier)", nas: "Air traffic system (NAS)", weather: "Severe weather", security: "Security" };
    const data = Object.entries(cz).map(([k, v]) => ({ k, v, lab: nm[k] })).sort((a, b) => b.v - a.v);
    legend("lg-s1", [{ lab: "Severe weather", col: C.orange }, { lab: "All other causes", col: C.grey }]);
    const m = { t: 4, r: 56, b: 44, l: 170 };
    const f = frame("s1", data.length * 38 + m.t + m.b, m);
    const x = d3.scaleLinear().domain([0, 0.45]).range([0, f.w]);
    const y = d3.scaleBand().domain(data.map(d => d.k)).range([0, f.h]).padding(0.32);
    gridV(f.g, x, f.h, 5);
    axisB(f.g, x, f.h, d => (d * 100) + "%", 5);
    axLab(f.g, f.w / 2, f.h + 36, "Share of all arrival delay minutes (%)");
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "dl")
      .attr("x", -10).attr("y", d => y(d.k) + y.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end")
      .attr("data-k", d => d.k).text(d => d.lab);
    const b = f.g.append("g").selectAll("path").data(data).join("path")
      .attr("d", d => hbar(x(0), x(d.v), y(d.k), y.bandwidth()))
      .attr("fill", d => d.k === "weather" ? C.orange : C.grey).attr("data-k", d => d.k);
    hover(b, f.g, d => d.k);
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "vl").attr("data-k", d => d.k)
      .attr("x", d => x(d.v) + 6).attr("y", d => y(d.k) + y.bandwidth() / 2).attr("dy", "0.35em")
      .style("font-weight", d => d.k === "weather" ? 700 : 400).style("fill", d => d.k === "weather" ? C.ink : null)
      .text(d => pct(d.v, 1));
    bindTip(b, d => `<div class="t">${d.lab}</div>${row("Share of delay minutes", pct(d.v, 1))}<div class="m">All US arrivals, 2022 to 2024</div>`);
  },

  s2() {
    const k = d3.select("#s2-jan").property("checked") ? "no_jan22" : "all";
    const data = tab(D.story.bands[k]);
    legend("lg-s2", [{ lab: "Cancelled (% of arriving flights)", col: C.hot }, { lab: "Delay minutes per arriving flight", col: C.cool }]);
    const nar = d3.select("#s2").node().clientWidth < 520;
    const m = { t: 22, r: 44, b: 46, l: nar ? 104 : 140 };
    const f = frame("s2", data.length * 46 + m.t + m.b, m);
    const gap = 36, pw = (f.w - gap) / 2;
    const y = d3.scaleBand().domain(data.map(d => d.band)).range([0, f.h]).padding(0.3);
    const lab = f.g.append("g").selectAll("g").data(data).join("g").attr("data-k", d => d.band)
      .attr("transform", d => `translate(-10,${y(d.band) + y.bandwidth() / 2})`);
    lab.append("text").attr("class", "dl").attr("text-anchor", "end").attr("dy", "-0.15em").text(d => d.band === "None" ? "No snow" : d.band);
    lab.append("text").attr("class", "vl").attr("text-anchor", "end").attr("dy", "1.05em").style("font-size", "11px")
      .text(d => nar ? `${d.am} mo, ${d.airports} ap` : `${d.am} months, ${d.airports} airports`);
    const panels = [
      { k: "cr", x0: 0, col: C.hot, dom: 0.12, fmt: v => pct(v, 1), tick: d => (d * 100) + "%", ttl: "Cancelled", ax: "% of flights" },
      { k: "mpf", x0: pw + gap, col: C.cool, dom: 24, fmt: v => f1(v), tick: d => d, ttl: "Delay", ax: "min per flight" }
    ];
    panels.forEach(p => {
      const g = f.g.append("g").attr("transform", `translate(${p.x0},0)`);
      const x = d3.scaleLinear().domain([0, p.dom]).range([0, pw]);
      gridV(g, x, f.h, 4);
      axisB(g, x, f.h, p.tick, 4);
      axLab(g, pw / 2, f.h + 36, `${p.ttl} (${p.ax})`);
      g.append("text").attr("class", "dl").attr("x", 0).attr("y", -8).style("font-weight", 600).text(p.ttl);
      g.append("g").selectAll("path").data(data).join("path").attr("data-k", d => d.band)
        .attr("d", d => hbar(x(0), x(d[p.k]), y(d.band), y.bandwidth())).attr("fill", p.col);
      g.append("g").selectAll("text").data(data).join("text").attr("class", "vl").attr("data-k", d => d.band)
        .attr("x", d => x(d[p.k]) + 5).attr("y", d => y(d.band) + y.bandwidth() / 2).attr("dy", "0.35em")
        .text(d => p.fmt(d[p.k])).filter((d, i) => i === data.length - 1)
        .append("tspan").attr("class", "ann").text(` ${(data[data.length - 1][p.k] / data[0][p.k]).toFixed(1)}×`);
    });
    const b0 = data[0];
    const hit = f.g.append("g").selectAll("rect").data(data).join("rect").attr("class", "hit")
      .attr("x", -m.l).attr("width", f.w + m.l + m.r).attr("y", d => y(d.band) - y.step() * y.paddingInner() / 2).attr("height", y.step());
    hover(hit, f.g, d => d.band);
    bindTip(hit, d => `<div class="t">${d.band === "None" ? "No snow" : d.band + " of snow"} in the month</div>` +
      row("Cancelled", pct(d.cr, 1)) + row("Delay minutes per flight", f1(d.mpf)) + row("Delayed 15+ min", pct(d.dr, 1)) +
      row("Arriving flights", fnum(d.fl)) + row("Airport-months", d.am) + row("Distinct airports", d.airports) +
      (d === b0 ? "" : `<div class="sp">Compared with months with no snow</div>` +
        spark([{ lab: "Cancel", v: d.cr / b0.cr, col: C.hot }, { lab: "Delay", v: d.mpf / b0.mpf, col: C.cool }], v => v.toFixed(1) + "\u00d7", { lw: 48 })) +
      `<div class="m">Dec to Feb${k === "no_jan22" ? ", without January 2022" : ""}</div>`);
  },

  s3() {
    const data = tab(D.story.snowgap.airports).sort((a, b) => b.med - a.med);
    legend("lg-s3", [
      { lab: "Snowier year cancelled more", col: C.orange },
      { lab: "Snowier year cancelled less", col: C.blue },
      ...(data.some(d => d.pairs < 4) ? [{ lab: "Paler bar: fewer than 4 month pairs", col: C.hotPale }] : [])
    ]);
    const nar = d3.select("#s3").node().clientWidth < 520;
    const m = { t: 6, r: nar ? 78 : 118, b: 46, l: nar ? 40 : 150 };
    const f = frame("s3", data.length * 19 + m.t + m.b, m);
    const x = d3.scaleLinear().domain([d3.min(data, d => d.med) - 0.002, d3.max(data, d => d.med) + 0.002]).nice().range([0, f.w]);
    const y = d3.scaleBand().domain(data.map(d => d.airport)).range([0, f.h]).padding(0.22);
    gridV(f.g, x, f.h, 6);
    axisB(f.g, x, f.h, d => (d > 0 ? "+" : "") + (d * 100).toFixed(0), 6);
    axLab(f.g, f.w / 2, f.h + 36, "Extra cancellations in the snowier year (percentage points)");
    f.g.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", -4).attr("y2", f.h).attr("stroke", C.ink2);
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "dl")
      .attr("x", -8).attr("y", d => y(d.airport) + y.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end")
      .style("font-size", "11.5px").attr("data-k", d => d.airport)
      .text(d => nar ? d.airport : `${d.airport} ${AP.get(d.airport).city}`.slice(0, 22));
    const col = d => d.med >= 0 ? (d.pairs < 4 ? C.hotPale : C.orange) : (d.pairs < 4 ? C.coolPale : C.blue);
    const b = f.g.append("g").selectAll("path").data(data).join("path")
      .attr("d", d => hbar(x(0), x(d.med), y(d.airport), y.bandwidth(), 3)).attr("fill", col).attr("data-k", d => d.airport);
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "vl").style("font-size", "11px").attr("data-k", d => d.airport)
      .attr("x", f.w + 6).attr("y", d => y(d.airport) + y.bandwidth() / 2).attr("dy", "0.35em")
      .text(d => nar ? `${d.pairs} · +${d.ds.toFixed(0)} in` : `${d.pairs} pairs · +${d.ds.toFixed(1)} in`);
    const hit = f.g.append("g").selectAll("rect").data(data).join("rect").attr("class", "hit")
      .attr("x", -m.l).attr("width", f.w + m.l + m.r).attr("y", d => y(d.airport)).attr("height", y.step());
    const mo = [11, 12, 1, 2, 3];
    hover(hit, f.g, d => d.airport);
    bindTip(hit, d => {
      const pr = D.pairs.filter(p => p.airport === d.airport).sort((a, b) => mo.indexOf(a.month) - mo.indexOf(b.month));
      return `<div class="t">${d.airport} &middot; ${AP.get(d.airport).city}, ${AP.get(d.airport).state}</div>` +
        row("Median extra cancellations", pts(d.med, 2) + " pts") + row("Month pairs", d.pairs) +
        row("Pairs where snowier year was higher", pct(d.up, 0)) + row("Median extra snow", f1(d.ds) + " in") +
        row("Flights in the snowier months", fnum(d.fl)) +
        `<div class="sp">Each month pair: snowier minus less snowy year (points)</div>` +
        spark(pr.map(p => ({ lab: `${MON[p.month - 1]} ${String(p.year_h).slice(2)}/${String(p.year_l).slice(2)}`, v: p.d * 100, col: p.d >= 0 ? C.hot : C.cool })),
          v => (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toFixed(2), { lw: 70, vw: 46 }) +
        `<div class="m">Click to open this airport in the explorer</div>`;
    });
    hit.on("click", (ev, d) => Airports.open(d.airport));
  },

  s3b() {
    const data = tab(D.story.snowgap.bands);
    legend("lg-s3b", [{ lab: "Share of pairs where the snowier year cancelled more", col: C.orange }]);
    const m = { t: 4, r: 70, b: 42, l: 118 };
    const f = frame("s3b", data.length * 34 + m.t + m.b, m);
    const x = d3.scaleLinear().domain([0, 1]).range([0, f.w]);
    const y = d3.scaleBand().domain(data.map(d => d.band)).range([0, f.h]).padding(0.3);
    gridV(f.g, x, f.h, 4);
    axisB(f.g, x, f.h, d => (d * 100) + "%", 4);
    axLab(f.g, f.w / 2, f.h + 34, "Share of month pairs (%)");
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "dl").style("font-size", "11.5px")
      .attr("x", -8).attr("y", d => y(d.band) + y.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(d => d.band);
    const b = f.g.append("g").selectAll("path").data(data).join("path")
      .attr("d", d => hbar(x(0), x(d.up), y(d.band), y.bandwidth())).attr("fill", C.orange).attr("data-k", d => d.band);
    hover(b, f.g, d => d.band);
    f.g.append("line").attr("x1", x(0.5)).attr("x2", x(0.5)).attr("y1", -2).attr("y2", f.h).attr("stroke", C.ink2).attr("stroke-dasharray", "3 3");
    f.g.append("g").selectAll("text").data(data).join("text").attr("class", "vl").style("font-size", "11.5px")
      .attr("x", d => x(d.up) + 5).attr("y", d => y(d.band) + y.bandwidth() / 2).attr("dy", "0.35em").attr("data-k", d => d.band)
      .text(d => `${pct(d.up, 0)} (${d.pairs})`);
    bindTip(b, d => `<div class="t">${d.band} snow in the snowier year</div>` + row("Pairs where it cancelled more", pct(d.up, 0)) +
      row("Month pairs", d.pairs) + row("Median gap", pts(d.med, 2) + " pts") + `<div class="m">Dashed line: 50%, what chance alone would give</div>`);
  },

  s4() {
    const k = d3.select("#s4-ext").property("checked") ? "all" : "no_ext";
    const cs = D.story.causes[k];
    d3.select("#s4-sub").text(`Same airport, same calendar month, 38 Great Lakes airports. ${k === "all" ? "All months" : "Without extreme airline-months"}: ${cs.total.toFixed(1)} extra minutes per flight, ${pct(cs.causes[0].share, 0)} of it filed as severe weather.`);
    legend("lg-s4", [{ lab: "Less snowy year", col: C.blue }, { lab: "Snowier year", col: C.orange }]);
    const data = cs.causes;
    const m = { t: 4, r: 50, b: 44, l: 176 };
    const f = frame("s4", data.length * 58 + m.t + m.b, m);
    const mx = d3.max([...D.story.causes.all.causes, ...D.story.causes.no_ext.causes], d => Math.max(d.hi, d.lo));
    const x = d3.scaleLinear().domain([0, mx * 1.08]).nice().range([0, f.w]);
    const y = d3.scaleBand().domain(data.map(d => d.cause)).range([0, f.h]).padding(0.26);
    const bh = y.bandwidth() / 2 - 1;
    gridV(f.g, x, f.h, 4);
    axisB(f.g, x, f.h, d => d, 4);
    axLab(f.g, f.w / 2, f.h + 36, "Delay minutes per arriving flight");
    const lab = f.g.append("g").selectAll("g").data(data).join("g").attr("data-k", d => d.cause).attr("transform", d => `translate(-10,${y(d.cause) + y.bandwidth() / 2})`);
    lab.append("text").attr("class", "dl").attr("text-anchor", "end").attr("dy", "-0.15em").text(d => d.cause);
    lab.append("text").attr("class", "vl").attr("text-anchor", "end").attr("dy", "1.05em").style("font-size", "11px")
      .text(d => `${d.d >= 0 ? "+" : "−"}${Math.abs(d.d).toFixed(2)} min (${pct(d.share, 0)} of increase)`);
    const sets = [{ k: "lo", col: C.blue, off: 0, lab: "Less snowy year" }, { k: "hi", col: C.orange, off: bh + 2, lab: "Snowier year" }];
    sets.forEach(s => {
      const b = f.g.append("g").selectAll("path").data(data).join("path")
        .attr("d", d => hbar(0, x(d[s.k]), y(d.cause) + s.off, bh, 3)).attr("fill", s.col).attr("data-k", d => d.cause);
      hover(b, f.g, d => d.cause);
      f.g.append("g").selectAll("text").data(data).join("text").attr("class", "vl").style("font-size", "11px").attr("data-k", d => d.cause)
        .attr("x", d => x(d[s.k]) + 5).attr("y", d => y(d.cause) + s.off + bh / 2).attr("dy", "0.35em").text(d => d[s.k].toFixed(2));
      bindTip(b, d => `<div class="t">${d.cause}</div>` + row("Less snowy year", d.lo.toFixed(2) + " min") + row("Snowier year", d.hi.toFixed(2) + " min") +
        row("Difference", (d.d >= 0 ? "+" : "") + d.d.toFixed(2) + " min") + row("Share of total increase", pct(d.share, 0)) +
        `<div class="m">${cs.pairs} airport month pairs, minutes per arriving flight</div>`);
    });
  }
};
