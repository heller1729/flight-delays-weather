let D, AP, AMBY, CMBY, US;

const CLEAN = [
  ["Joined flights to weather", "Matched each airport to the NOAA station on its own field through isd-history (ICAO code and station number). Rows with no weather month were dropped (inner join): 36 airports lost entirely, about 1% of flights."],
  ["Blank rows and blank delay counts", "Dropped 80 airline-airport-months with every field blank; filled 29 blank delay counts with 0 where every delay cause was also 0."],
  ["Renamed airports and airlines", "Used the latest name for 23 airports renamed during 2022 to 2024, and one spelling for CommuteAir (C5), so nothing is split in two."],
  ["State and airline type", "Added the state (parsed from the airport name, for the region filter) and an airline type: legacy (AA, DL, UA, AS, HA), budget (WN, B6, NK, F9, G4) or regional (11 others)."],
  ["Small months", "Kept airline-airport-months with fewer than 30 flights but flagged them; all rates are weighted by flights."],
  ["Weather columns", "Kept 14 of about 60 NOAA elements, confirmed units (mm, m/s, degrees C), and blanked 3 impossible wind readings. Blank snowfall stays blank: not measured is not zero."],
  ["Extreme months", "Flagged, not deleted: 50 extreme airline-months (incl. Southwest Dec 2022), 422 extreme airport-months and 292 extreme weather months (Buffalo Dec 2022, Hurricane Ian)."],
  ["Spot check", "20 random rows checked field by field against the raw BTS and NOAA files: 740 of 740 values matched."]
];

function about() {
  const t = d3.select("#clean-tbl");
  t.append("thead").append("tr").html("<th>Step</th><th>What we did</th>");
  t.append("tbody").selectAll("tr").data(CLEAN).join("tr").html(d => `<td><strong>${d[0]}</strong></td><td>${d[1]}</td>`);
  const T = D.meta.totals, lost = D.meta.lost;
  const sg = D.story.snowgap;
  const items = [
    `<strong>Kept:</strong> ${fnum(T.rows)} airline-airport-months, ${T.airports} airports, ${T.carriers} airlines, ${fnum(T.flights)} arriving flights, January 2022 to December 2024. The join keeps 96.0% of rows and ${pct(T.flights / T.raw_flights, 1)} of flights.`,
    `<strong>Lost in the join:</strong> ${T.lost_airports} airports with no usable weather station, mostly small. The two mid-sized ones are ${lost[0].airport} (${lost[0].name}, ${fnum(lost[0].fl)} flights) and ${lost[1].airport} (${lost[1].name}, ${fnum(lost[1].fl)}). Others: ${lost.slice(2).map(d => d.airport).join(", ")}.`,
    `<strong>Snowfall gaps:</strong> snowfall is measured in ${pct(T.snow_measured, 0)} of airport-months, so about 40% have no reading. In the Great Lakes, ${sg.no_snow.length} of ${sg.region_airports} airports have no winter snowfall reading at all: ${sg.no_snow.join(", ")}.`,
    `<strong>Not on the map:</strong> airports in Puerto Rico, the U.S. Virgin Islands and the Pacific territories are listed below the map and in the table instead.`
  ];
  d3.select("#cov").selectAll("li").data(items).join("li").html(d => d);
  d3.select("#ext-n").text(T.ext_cm);
}

const Hero = {
  draw() {
    const sg = D.story.snowgap, ap = tab(sg.airports).sort((a, b) => b.med - a.med);
    d3.select("#t1").html(`${sg.up_airports}<span class="u">/${sg.n_airports}</span>`);
    const v1 = d3.select("#t1v").html(""), W1 = v1.node().clientWidth || 300;
    const n = ap.length, gap = 3, sz = Math.min(14, Math.floor((W1 - gap * (n / 2 - 1)) / (n / 2)));
    const s1 = v1.append("svg").attr("width", W1).attr("height", sz * 2 + gap);
    const q = s1.selectAll("rect").data(ap).join("rect")
      .attr("x", (d, i) => (i % (n / 2)) * (sz + gap)).attr("y", (d, i) => Math.floor(i / (n / 2)) * (sz + gap))
      .attr("width", sz).attr("height", sz).attr("rx", 2.5).attr("fill", d => d.med > 0 ? C.hot : C.cool);
    bindTip(q, d => `<div class="t">${d.airport} &middot; ${AP.get(d.airport).city}</div>` + row("Median extra cancellations", pts(d.med, 2) + " pts") + row("Month pairs", d.pairs));

    const b = tab(D.story.bands.all), lo = b[0], hi = b[b.length - 1];
    d3.select("#t2").html(`${pct(lo.cr, 1)} <span class="ar">&rarr;</span> ${pct(hi.cr, 1)}`);
    const v2 = d3.select("#t2v").html(""), W2 = v2.node().clientWidth || 300;
    const s2 = v2.append("svg").attr("width", W2).attr("height", 40);
    const x2 = d3.scaleLinear().domain([0, hi.cr]).range([0, W2 - 120]);
    [[lo, "no snow", C.cool, 2], [hi, "24+ in", C.hot, 22]].forEach(([d, l, c, y]) => {
      s2.append("text").attr("class", "vl").attr("x", 0).attr("y", y + 8).attr("dy", "0.1em").text(l);
      s2.append("path").attr("d", hbar(62, 62 + x2(d.cr), y, 12, 3)).attr("fill", c);
    });
    s2.append("text").attr("class", "ann").attr("x", 62 + x2(hi.cr) + 6).attr("y", 31).text(`${(hi.cr / lo.cr).toFixed(1)}×`);

    const cz = D.meta.totals.causes, ord = ["late_aircraft", "carrier", "nas", "weather", "security"];
    const nm = { late_aircraft: "Late aircraft", carrier: "Airline", nas: "NAS", weather: "Severe weather", security: "Security" };
    d3.select("#t3").html(pct(cz.weather, 1));
    const v3 = d3.select("#t3v").html(""), W3 = v3.node().clientWidth || 300;
    const s3 = v3.append("svg").attr("width", W3).attr("height", 40);
    let acc = 0;
    const segs = ord.map(k => { const o = { k, v: cz[k], x0: acc }; acc += cz[k]; return o; });
    const x3 = d3.scaleLinear().domain([0, 1]).range([0, W3]);
    const r3 = s3.selectAll("rect").data(segs).join("rect").attr("x", d => x3(d.x0)).attr("y", 4)
      .attr("width", d => Math.max(1, x3(d.v) - 2)).attr("height", 14).attr("rx", 2)
      .attr("fill", d => d.k === "weather" ? C.hot : C.grey);
    bindTip(r3, d => `<div class="t">${nm[d.k]}</div>` + row("Share of delay minutes", pct(d.v, 1)));
    const w = segs.find(d => d.k === "weather");
    s3.append("text").attr("class", "ann").attr("x", x3(w.x0 + w.v)).attr("y", 34).attr("text-anchor", "end").text("weather ↑");
  }
};

function redrawAll() {
  Hero.draw(); Story.draw(); Airports.update(); Airlines.draw(); More.draw();
}

function themeUi() {
  d3.select("#theme-btn").on("click", () => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
    redrawAll();
  });
  setTheme(document.documentElement.dataset.theme || "light", false);
  const pg = document.getElementById("prog");
  const upd = () => { const h = document.documentElement.scrollHeight - innerHeight; pg.style.width = (h > 0 ? 100 * scrollY / h : 0) + "%"; };
  addEventListener("scroll", upd, { passive: true });
  upd();
}

function navSpy() {
  const ids = ["story", "airports", "airlines", "more", "about", "takeaways"];
  const links = d3.selectAll(".bar nav a");
  const io = new IntersectionObserver(es => {
    es.forEach(e => {
      if (e.isIntersecting) links.classed("on", function () { return this.getAttribute("href") === "#" + e.target.id; });
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  ids.forEach(id => io.observe(document.getElementById(id)));
}

Promise.all([
  d3.json("data/meta.json"), d3.json("data/story.json"), d3.json("data/airport_months.json"),
  d3.json("data/carrier_months.json"), d3.json("data/airline_airport_months.json"), d3.json("data/states-10m.json")
]).then(([meta, story, am, cm, aam, us]) => {
  meta.airports = tab(meta.airports);
  meta.carriers = tab(meta.carriers);
  meta.lost = tab(meta.lost);
  D = { meta, story, am: tab(am), cm: tab(cm), aam: tab(aam) };
  D.pairs = tab(story.snowgap.pairs);
  AP = new Map(meta.airports.map(a => [a.airport, a]));
  AMBY = d3.group(D.am, d => d.ap);
  CMBY = d3.group(D.cm, d => d.carrier);
  US = topojson.feature(us, us.objects.states);
  themeUi();
  Hero.draw();
  Story.init();
  Airports.init();
  Airlines.init();
  More.init();
  about();
  navSpy();
  onResize(redrawAll);
}).catch(err => {
  console.error(err);
  d3.select("main").insert("div", ":first-child").attr("class", "wrap")
    .html(`<p class="card" style="margin-top:24px">The data could not be loaded (${err.message}). If you opened this file directly from disk, serve the folder over HTTP instead, for example <code>python -m http.server</code>.</p>`);
});
