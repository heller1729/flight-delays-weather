"""Builds the small JSON files the site loads, from the Part 2 clean data.

Usage: python build_data.py [path to Dashboard Part 2] [output folder]
The logic mirrors rounds.ipynb so every number matches the Part 2 analysis.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

here = Path(__file__).resolve().parent
src = Path(sys.argv[1]) if len(sys.argv) > 1 else here.parents[2] / "Dashboard Part 2"
dst = Path(sys.argv[2]) if len(sys.argv) > 2 else here.parent / "data"
dst.mkdir(exist_ok=True)

df = pd.read_csv(src / "data/clean/flights_weather.csv")
reg = ["IL", "IN", "MI", "MN", "OH", "WI", "ND", "SD"]
gl = df.state.isin(reg) | (df.airport == "BUF")
df["gl"] = gl
wn22 = (df.carrier == "WN") & (df.year == 2022) & (df.month == 12)


def agg(d, by):
    g = d.groupby(by).agg(fl=("arr_flights", "sum"), dl=("arr_del15", "sum"), cx=("arr_cancelled", "sum"),
                          mins=("arr_delay", "sum"), wx=("weather_delay", "sum"), nas=("nas_delay", "sum"),
                          la=("late_aircraft_delay", "sum"), ca=("carrier_delay", "sum")).reset_index()
    return g.assign(dr=g.dl / g.fl, cr=g.cx / g.fl, mpd=g.mins / g.dl,
                    wx_f=g.wx / g.fl, nas_f=g.nas / g.fl, la_f=g.la / g.fl, ca_f=g.ca / g.fl)


def r(v, n=4):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        f = round(float(v), n)
        return int(f) if f.is_integer() else f
    if isinstance(v, np.bool_):
        return bool(v)
    return v


def tab(d, cols, nd=None):
    nd = nd or {}
    return {"cols": cols, "rows": [[r(x, nd.get(c, 4)) for c, x in zip(cols, row)] for row in d[cols].itertuples(index=False)]}


def save(name, obj):
    p = dst / name
    p.write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")
    print(f"{name}: {p.stat().st_size / 1024:,.0f} KB")


# airport-month (all carriers), plus the part that comes from extreme carrier-months
sm = ["arr_flights", "arr_cancelled", "arr_del15", "arr_delay", "weather_delay", "nas_delay",
      "late_aircraft_delay", "carrier_delay", "security_delay"]
am = df.groupby(["airport", "year", "month"])[sm].sum()
k = ["fl", "cx", "dl", "mins", "wx", "nas", "la", "ca", "sec"]
ax = df[df.out_cm].groupby(["airport", "year", "month"])[sm].sum()
ax.columns = ["x" + c for c in k]
am = am.join(ax).fillna({"x" + c: 0 for c in k})
am = am.join(df.groupby(["airport", "year", "month"]).snow_mm.first()).reset_index()
am["snow"] = am.snow_mm / 25.4
am.columns = ["ap", "y", "m"] + k + ["x" + c for c in k] + ["snow_mm", "snow"]
for c in k + ["x" + c for c in k]:
    am[c] = am[c].round().astype(int)
amc = ["ap", "y", "m"] + k + ["x" + c for c in k] + ["snow"]
save("airport_months.json", tab(am, amc, {"snow": 1}))

# carrier-month (all airports)
cm = df.groupby(["carrier", "year", "month"]).agg(fl=("arr_flights", "sum"), cx=("arr_cancelled", "sum"),
                                                  dl=("arr_del15", "sum"), mins=("arr_delay", "sum"),
                                                  ext=("out_cm", "max")).reset_index()
for c in ["fl", "cx", "dl", "mins"]:
    cm[c] = cm[c].round().astype(int)
cm["ext"] = cm.ext.astype(int)
save("carrier_months.json", tab(cm, ["carrier", "year", "month", "fl", "cx", "dl", "mins", "ext"]))

# airline at airport by month, for the busiest airports
top = df.groupby("airport").arr_flights.sum().sort_values(ascending=False)
busy = top.head(30).index.tolist()
ac = df[df.airport.isin(busy)].groupby(["airport", "carrier", "year", "month"]).agg(
    fl=("arr_flights", "sum"), cx=("arr_cancelled", "sum"), dl=("arr_del15", "sum"),
    mins=("arr_delay", "sum"), ext=("out_cm", "max")).reset_index()
for c in ["fl", "cx", "dl", "mins"]:
    ac[c] = ac[c].round().astype(int)
ac["ext"] = ac.ext.astype(int)
save("airline_airport_months.json", tab(ac, ["airport", "carrier", "year", "month", "fl", "cx", "dl", "mins", "ext"]))

# funnel (rounds.ipynb 11 / 12-4), leave-one-out carrier-mix expected rate
ap2 = agg(df, ["airport"])
p0 = ap2.dl.sum() / ap2.fl.sum()
se = np.sqrt(p0 * (1 - p0) / ap2.fl)
Z = 3.09
cs_tot = df.groupby("carrier")[["arr_flights", "arr_del15"]].sum()
ca_ = df.groupby(["airport", "carrier"])[["arr_flights", "arr_del15"]].sum().reset_index()
ca_ = ca_.merge(cs_tot, left_on="carrier", right_index=True, suffixes=("", "_sys"))
ca_["loo"] = (ca_.arr_del15_sys - ca_.arr_del15) / (ca_.arr_flights_sys - ca_.arr_flights)
ca_["exp_n"] = ca_.loo * ca_.arr_flights
ex = ca_.groupby("airport").agg(exp_n=("exp_n", "sum"), fl=("arr_flights", "sum"))
ap2["exp"] = ap2.airport.map(ex.exp_n / ex.fl)
ap2["excess"] = ap2.dr - ap2.exp
z2 = ap2.excess / se
zw2 = z2.clip(z2.quantile(0.1), z2.quantile(0.9))
phi2 = (zw2 ** 2).mean()
ap2["lim"] = Z * np.sqrt(phi2) * se
ap2["out"] = np.where(ap2.excess > ap2.lim, "worse", np.where(ap2.excess < -ap2.lim, "better", ""))
tc = df.groupby(["airport", "carrier"]).arr_flights.sum().reset_index().sort_values("arr_flights", ascending=False)
tp = tc.groupby("airport").head(1).set_index("airport")
ap2["top_carrier"] = ap2.airport.map(tp.carrier)
ap2["top_share"] = ap2.airport.map(tp.arr_flights) / ap2.fl
ap2["n_carriers"] = ap2.airport.map(df.groupby("airport").carrier.nunique())

# coordinates: station WBAN -> isd-history, latest record
st = pd.read_csv(src / "data/airport_station.csv")
isd = pd.read_csv(src / "data/raw/isd-history.csv", dtype=str)
isd = isd[isd.WBAN != "99999"].sort_values("END").drop_duplicates("WBAN", keep="last").set_index("WBAN")
st["wban"] = st.sid.str[-5:]
st["lat"] = st.wban.map(isd.LAT).astype(float)
st["lon"] = st.wban.map(isd.LON).astype(float)
miss = st[st.lat.isna()]
if len(miss):
    by_icao = pd.read_csv(src / "data/raw/isd-history.csv", dtype=str).sort_values("END").drop_duplicates("ICAO", keep="last").set_index("ICAO")
    st.loc[miss.index, "lat"] = miss.icao.map(by_icao.LAT).astype(float)
    st.loc[miss.index, "lon"] = miss.icao.map(by_icao.LON).astype(float)
st = st.set_index("airport")

nm = df.groupby("airport").agg(name=("airport_name", "last"), state=("state", "first"), gl=("gl", "first"),
                               snow_n=("snow_mm", lambda s: s.notna().sum())).reset_index()
nm = nm.merge(ap2[["airport", "fl", "dr", "cr", "exp", "excess", "lim", "out", "top_carrier", "top_share", "n_carriers"]], on="airport")
nm["lat"] = nm.airport.map(st.lat)
nm["lon"] = nm.airport.map(st.lon)
assert nm.lat.notna().all(), nm[nm.lat.isna()].airport.tolist()
nm["city"] = nm.name.str.split(":").str[0].str.replace(r",\s*[A-Z]{2}$", "", regex=True)
nm["full"] = nm.name.str.split(":").str[1].str.strip()
snow_ap = df[df.snow_mm.notna()].groupby("airport").size()
nm["snow_n"] = nm.airport.map(snow_ap).fillna(0).astype(int)
nm["months_n"] = nm.airport.map(am.groupby("ap").size())

carriers = df.groupby("carrier").agg(name=("carrier_name", "last"), tier=("tier", "first"),
                                     fl=("arr_flights", "sum")).reset_index().sort_values("fl", ascending=False)

raw = pd.read_csv(src / "data/raw/Airline_Delay_Cause.csv", usecols=["year", "airport", "airport_name", "arr_flights"])
raw = raw[raw.year.between(2022, 2024)]
lost = raw[~raw.airport.isin(df.airport)].groupby("airport").agg(name=("airport_name", "last"), fl=("arr_flights", "sum"))
lost = lost.sort_values("fl", ascending=False).reset_index()

cz = df[["carrier_delay", "weather_delay", "nas_delay", "security_delay", "late_aircraft_delay"]].sum()
meta = {
    "airports": tab(nm.sort_values("fl", ascending=False),
                    ["airport", "city", "full", "state", "lat", "lon", "gl", "fl", "dr", "cr", "exp", "excess", "lim",
                     "out", "top_carrier", "top_share", "n_carriers", "snow_n", "months_n"]),
    "carriers": tab(carriers, ["carrier", "name", "tier", "fl"]),
    "busy": busy,
    "lost": tab(lost, ["airport", "name", "fl"], {"fl": 0}),
    "totals": {
        "rows": len(df), "airports": int(df.airport.nunique()), "carriers": int(df.carrier.nunique()),
        "flights": r(df.arr_flights.sum(), 0), "raw_rows": int(len(raw)), "raw_flights": r(raw.arr_flights.sum(), 0),
        "raw_airports": int(raw.airport.nunique()), "lost_airports": int(len(lost)),
        "station_months": int(am.shape[0]), "snow_measured": r(am.snow.notna().mean()),
        "nat_dr": r(p0), "nat_cr": r(df.arr_cancelled.sum() / df.arr_flights.sum()), "phi": r(phi2, 2),
        "causes": {k: r(v / cz.sum()) for k, v in zip(["carrier", "weather", "nas", "security", "late_aircraft"], cz)},
        "ext_cm": int(df[df.out_cm].groupby(["carrier", "year", "month"]).ngroups),
    },
}
save("meta.json", meta)

# Claim A: same airport, same calendar month, snowiest vs least snowy year (rounds.ipynb 11, R3-2)
def snow_pairs(d):
    a = agg(d[d.month.isin([11, 12, 1, 2, 3]) & d.gl], ["airport", "year", "month"])
    a = a.merge(d.groupby(["airport", "year", "month"]).snow_mm.first().reset_index(), on=["airport", "year", "month"])
    a = a[(a.fl >= 30) & a.snow_mm.notna()]
    a = a[a.groupby(["airport", "month"]).snow_mm.transform("size") >= 2]
    h = a.loc[a.groupby(["airport", "month"]).snow_mm.idxmax()]
    lo = a.loc[a.groupby(["airport", "month"]).snow_mm.idxmin()]
    p = h.merge(lo, on=["airport", "month"], suffixes=("_h", "_l"))
    return p[p.snow_mm_h > p.snow_mm_l]


def cause_split(p):
    rr = []
    for c, lab in [("wx", "Severe weather"), ("nas", "Air traffic system (NAS)"), ("la", "Late-arriving aircraft"), ("ca", "Airline (carrier)")]:
        hi = p[f"{c}_h"].sum() / p.fl_h.sum()
        lo = p[f"{c}_l"].sum() / p.fl_l.sum()
        rr.append({"cause": lab, "hi": r(hi, 3), "lo": r(lo, 3), "d": r(hi - lo, 3)})
    tot = sum(x["d"] for x in rr)
    for x in rr:
        x["share"] = r(x["d"] / tot, 3)
    return {"causes": rr, "total": r(tot, 2), "pairs": len(p)}


pr = snow_pairs(df)
rx = agg(df[~df.gl], ["year", "month"])[["year", "month", "cr"]].rename(columns={"cr": "nx"})
q = pr.merge(rx.rename(columns={"year": "year_h", "nx": "nx_h"}), on=["year_h", "month"]).merge(
    rx.rename(columns={"year": "year_l", "nx": "nx_l"}), on=["year_l", "month"])
q["d"] = (q.cr_h - q.nx_h) - (q.cr_l - q.nx_l)
q["ds"] = (q.snow_mm_h - q.snow_mm_l) / 25.4
q["sh"] = q.snow_mm_h / 25.4
q["sl"] = q.snow_mm_l / 25.4
q["band"] = pd.cut(q.ds, [0, 3, 8, 100], labels=["Under 3 in more", "3 to 8 in more", "8+ in more"])
pa = q.groupby("airport").agg(pairs=("d", "size"), med=("d", "median"), up=("d", lambda x: (x > 0).mean()),
                              ds=("ds", "median"), fl=("fl_h", "sum")).reset_index().sort_values("med", ascending=False)
bd = q.groupby("band", observed=True).agg(pairs=("d", "size"), med=("d", "median"), up=("d", lambda x: (x > 0).mean())).reset_index()
yr = q.groupby("year_h").agg(pairs=("d", "size"), airports=("airport", "nunique"), med=("d", "median"),
                             up=("d", lambda x: (x > 0).mean())).reset_index()

# MDW with O'Hare's snowfall, sensitivity only (rounds.ipynb 9b)
nat = agg(df, ["year", "month"])[["year", "month", "cr"]].rename(columns={"cr": "nat"})
ords = df[df.airport == "ORD"].groupby(["year", "month"]).snow_mm.first()
md = agg(df[(df.airport == "MDW") & df.month.isin([11, 12, 1, 2, 3])], ["year", "month"])
md["snow_mm"] = md.set_index(["year", "month"]).index.map(ords)
md = md.merge(nat, on=["year", "month"])
h_ = md.loc[md.groupby("month").snow_mm.idxmax()].set_index("month")
l_ = md.loc[md.groupby("month").snow_mm.idxmin()].set_index("month")
mdp = pd.DataFrame({"year_h": h_.year, "year_l": l_.year, "sh": h_.snow_mm / 25.4, "sl": l_.snow_mm / 25.4,
                    "cr_h": h_.cr, "cr_l": l_.cr, "d": (h_.cr - h_.nat) - (l_.cr - l_.nat), "fl_h": h_.fl})
mdp = mdp[mdp.sh > mdp.sl]

# Claim B: winter snowfall bands (R3-3, 12-1, 12-5)
wn_ = df[df.month.isin([12, 1, 2])]
wa = agg(wn_, ["airport", "year", "month"]).merge(wn_.groupby(["airport", "year", "month"]).snow_mm.first().reset_index(),
                                                   on=["airport", "year", "month"])
wa = wa[(wa.fl >= 100) & wa.snow_mm.notna()]
labs = ["None", "0 to 2 in", "2 to 6 in", "6 to 12 in", "12 to 24 in", "24+ in"]
wa["band"] = pd.cut(wa.snow_mm / 25.4, [-0.1, 0, 2, 6, 12, 24, 1000], labels=labs)


def bands(w):
    b = w.groupby("band", observed=True).agg(am=("fl", "size"), airports=("airport", "nunique"), fl=("fl", "sum"),
                                             cx=("cx", "sum"), mins=("mins", "sum"), dl=("dl", "sum")).reset_index()
    b = b.assign(cr=b.cx / b.fl, mpf=b.mins / b.fl, dr=b.dl / b.fl)
    b["band"] = b.band.astype(str)
    return tab(b, ["band", "am", "airports", "fl", "cr", "mpf", "dr"])


# Claim C
ca_all = cause_split(pr)
ca_nocm = cause_split(snow_pairs(df[~df.out_cm]))

# Claim D extras: Delta vs Endeavor (12-2), Alaska at shared airports (12-3)
w3 = df[df.month.isin([12, 1, 2])]
mr = []
for m, rg in [("DL", "9E"), ("AA", "MQ"), ("AA", "PT"), ("AA", "OH"), ("AS", "QX")]:
    a = w3[w3.carrier == m].groupby(["airport", "year", "month"])[["arr_flights", "arr_cancelled"]].sum()
    b = w3[w3.carrier == rg].groupby(["airport", "year", "month"])[["arr_flights", "arr_cancelled"]].sum()
    j = a.add_suffix("_m").join(b.add_suffix("_r"), how="inner")
    j = j[(j.arr_flights_m >= 30) & (j.arr_flights_r >= 30)]
    jm = j.arr_cancelled_m / j.arr_flights_m
    jr = j.arr_cancelled_r / j.arr_flights_r
    mr.append({"main": m, "regional": rg, "am": len(j), "airports": int(j.index.get_level_values(0).nunique()),
               "cr_m": r(j.arr_cancelled_m.sum() / j.arr_flights_m.sum()), "cr_r": r(j.arr_cancelled_r.sum() / j.arr_flights_r.sum()),
               "up": r((jr > jm).mean())})
al = []
for c in ["DL", "UA"]:
    sh = sorted(set(w3[w3.carrier == "AS"].airport) & set(w3[w3.carrier == c].airport))
    s_ = w3[w3.airport.isin(sh)]
    a = s_[s_.carrier == "AS"]
    o = agg(s_[s_.carrier == c], ["airport"]).set_index("airport")
    asf = a.groupby("airport").arr_flights.sum()
    al.append({"vs": c, "airports": len(sh), "as_cr": r(a.arr_cancelled.sum() / a.arr_flights.sum()),
               "other_cr": r((o.cr * asf).sum() / asf.sum())})
wsea = df[df.month.isin([12, 1, 2]) & (df.carrier == "WN")]

story = {
    "snowgap": {
        "airports": tab(pa, ["airport", "pairs", "med", "up", "ds", "fl"], {"ds": 1}),
        "pairs": tab(q.sort_values(["airport", "month"]), ["airport", "month", "year_h", "year_l", "sh", "sl", "cr_h", "cr_l",
                                                            "nx_h", "nx_l", "d", "fl_h", "fl_l"], {"sh": 1, "sl": 1}),
        "n_pairs": len(q), "n_airports": int(q.airport.nunique()), "up_airports": int((pa.med > 0).sum()),
        "up": r((q.d > 0).mean()), "med": r(q.d.median()),
        "bands": tab(bd.assign(band=bd.band.astype(str)), ["band", "pairs", "med", "up"]),
        "years": tab(yr, ["year_h", "pairs", "airports", "med", "up"]),
        "mdw": {"pairs": len(mdp), "med": r(mdp.d.median()), "up": r((mdp.d > 0).mean()),
                "rows": tab(mdp.reset_index(), ["month", "year_h", "year_l", "sh", "sl", "cr_h", "cr_l", "d", "fl_h"], {"sh": 1, "sl": 1})},
        "region_airports": int(df[df.gl].airport.nunique()),
        "no_snow": sorted(set(df[df.gl].airport) - set(df[df.gl & df.snow_mm.notna() & df.month.isin([11, 12, 1, 2, 3])].airport)),
    },
    "bands": {"all": bands(wa), "no_jan22": bands(wa[~((wa.year == 2022) & (wa.month == 1))])},
    "causes": {"all": ca_all, "no_ext": ca_nocm},
    "regionals": mr,
    "alaska": al,
    "wn_winter": {"with": r(wsea.arr_cancelled.sum() / wsea.arr_flights.sum()),
                  "without": r(wsea[~wn22.loc[wsea.index]].arr_cancelled.sum() / wsea[~wn22.loc[wsea.index]].arr_flights.sum())},
}
save("story.json", story)

print("\nchecks against REQUIREMENTS.md")
print(f"A: {story['snowgap']['up_airports']} of {story['snowgap']['n_airports']} airports; {q.d.gt(0).mean():.0%} of pairs, median {q.d.median() * 100:+.2f}")
print(bd.assign(med=bd.med * 100).round(3).to_string(index=False))
print(yr.round(3).to_string(index=False))
print(f"MDW {len(mdp)} pairs, median {mdp.d.median() * 100:+.2f}")
print("B:", story["bands"]["all"]["rows"][0], story["bands"]["all"]["rows"][-1])
print("B no Jan 2022:", story["bands"]["no_jan22"]["rows"][0][4], story["bands"]["no_jan22"]["rows"][-1][4])
print(f"C: {ca_all['total']} ({ca_all['causes'][0]['share']:.0%} weather), {ca_nocm['total']} ({ca_nocm['causes'][0]['share']:.0%})")
print(f"severe weather share of delay minutes: {meta['totals']['causes']['weather']:.1%}")
dl = cm[(cm.carrier == "DL") & cm.month.isin([12, 1, 2])].groupby("year")[["cx", "fl"]].sum()
print("D: Delta winter per 1,000:", (dl.cx / dl.fl * 1000).round(1).to_dict())
asw = cm[(cm.carrier == "AS") & cm.month.isin([12, 1, 2])].groupby("year")[["cx", "fl"]].sum()
print("   Alaska winter %:", (asw.cx / asw.fl * 100).round(2).to_dict(), al)
print("   Southwest:", story["wn_winter"], " Delta vs Endeavor:", mr[0])
print(f"E: {(ap2.out == 'worse').sum()} worse, {(ap2.out == 'better').sum()} better of {len(ap2)};",
      (ap2.set_index("airport").excess[["ASE", "PGD", "SLC"]] * 100).round(1).to_dict())
print(f"lost airports {len(lost)}: {lost.airport.head(5).tolist()}")
