"""Build the data file of the companion figure.

Reads the Business Dynamics Statistics table by firm size (raw, read only) and
result files under 02_analysis/*/results/, and writes data/scene.json. Every
number shown in the web app comes from one of these files; nothing is typed by
hand. Run from anywhere:

    py -3.12 "06_Web App/build_data.py"

Sources:
    01_raw_data/bds/bds2023_vcn4_fz.csv   firms, establishments, employment by firm size, NAICS 2382
    02_analysis 14  trades_by_size.csv     enterprises, establishments, employment by size, the two trades
    02_analysis 16  r3_figS04_industries.csv, r3_figS04_summary.csv, c09_staircase_summary.csv
    02_analysis 18  annual_series.csv, window_means.csv
    02_analysis 19  levels_annual.csv, r2_class_annual.csv, r2_waves_by_class.csv, fig05_shares.csv
"""
import json
import math
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
ANALYSIS = ROOT / "02_analysis"
RAW_BDS = ROOT / "01_raw_data" / "bds" / "bds2023_vcn4_fz.csv"
MANUSCRIPT_SOURCE = ROOT / "03_manuscript" / "_source" / "manuscript"
OUT = HERE / "data"

D14 = ANALYSIS / "14_susb_enterprise_panel" / "results"
D16 = ANALYSIS / "16_bds_cross_industry_demographics" / "results"
D18 = ANALYSIS / "18_susb_annual_series_and_seams" / "results"
D19 = ANALYSIS / "19_bds_establishment_openings_by_firm_size" / "results"

TITLE = "The Rise of Large Employers in an Industry of Small Firms"
MEASURES = ("firms", "estabs", "emp")

BDS_CLASSES = [
    ("a) 1 to 4", "1-4", "1 to 4", False),
    ("b) 5 to 9", "5-9", "5 to 9", False),
    ("c) 10 to 19", "10-19", "10 to 19", False),
    ("d) 20 to 99", "20-99", "20 to 99", False),
    ("e) 100 to 499", "100-499", "100 to 499", False),
    ("f) 500 to 999", "500-999", "500 to 999", True),
    ("g) 1000 to 2499", "1000-2499", "1,000 to 2,499", True),
    ("h) 2500 to 4999", "2500-4999", "2,500 to 4,999", True),
    ("i) 5000 to 9999", "5000-9999", "5,000 to 9,999", True),
    ("j) 10000+", "10000+", "10,000 or more", True),
]
SUSB_CLASSES = [
    ("0-4", "Under 5", False),
    ("5-9", "5 to 9", False),
    ("10-19", "10 to 19", False),
    ("20-99", "20 to 99", False),
    ("100-499", "100 to 499", False),
    ("500+", "500 or more", True),
]


def num(x, digits=4):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return None
    return round(float(x), digits)


def whole(x):
    v = float(x)
    if v != round(v):
        raise SystemExit(f"a count that is not a whole number: {x}")
    return int(round(v))


def same(a, b, what, tol=1e-6):
    if abs(float(a) - float(b)) > tol:
        raise SystemExit(f"{what}: {a} against {b}")


def window_means(series):
    means = pd.read_csv(D18 / "window_means.csv")
    m = means[(means.measure == "emp_share_500p") & (means.series == series)].set_index("window").mean_of_annual
    return [{"label": w, "share": num(m[w])} for w in ("2003-2005", "2020-2022")]


def bds_scene():
    raw = pd.read_csv(RAW_BDS, dtype=str, keep_default_na=False)
    x = raw[raw.vcnaics4 == "2382"].copy()
    x["year"] = x.year.astype(int)
    years = sorted(x.year.unique().tolist())
    series = {m: [] for m in MEASURES}
    for code, _, _, _ in BDS_CLASSES:
        s = x[x.fsize == code].set_index("year").loc[years]
        for m in MEASURES:
            series[m].append([whole(v) for v in pd.to_numeric(s[m])])
    large = [i for i, c in enumerate(BDS_CLASSES) if c[3]]

    levels = pd.read_csv(D19 / "levels_annual.csv", dtype={"level": str})
    levels = levels[levels.level == "2382"]
    top = levels[levels.group == "500+"].set_index("year").loc[years]
    everyone = levels[levels.group == "all"].set_index("year").loc[years]
    classes = pd.read_csv(D19 / "r2_class_annual.csv", dtype={"level": str})
    classes = classes[classes.level == "2382"]
    annual = pd.read_csv(D18 / "annual_series.csv")
    annual = annual[annual.series == "bds_2382"].set_index("year").loc[years]
    for k, year in enumerate(years):
        for m in ("estabs", "emp"):
            same(sum(series[m][i][k] for i in large), top[m].iloc[k], f"{m} of firms of 500 or more, {year}")
            same(sum(row[k] for row in series[m]), everyone[m].iloc[k], f"{m} of all firms, {year}")
        same(sum(series["firms"][i][k] for i in large), annual.firms_500p.iloc[k], f"firms of 500 or more, {year}")
    for i in large:
        c = classes[classes.size_class == BDS_CLASSES[i][1]].set_index("year").loc[years]
        for m in ("estabs", "emp"):
            for k in range(len(years)):
                same(series[m][i][k], c[m].iloc[k], f"{m} of class {BDS_CLASSES[i][1]}")
    gap = max(abs(sum(row[k] for row in series["firms"]) - annual.firms.iloc[k]) / annual.firms.iloc[k]
              for k in range(len(years)))
    print(f"  firms: the size classes add up to the published total within {100 * gap:.3f}%")

    estabs = top.estabs
    emp = top.emp
    share = 100 * top.emp / everyone.emp
    waves = pd.read_csv(D19 / "r2_waves_by_class.csv", dtype={"level": str})
    waves = waves[waves.size_class == "500+"].set_index(["level", "wave"])
    shares = pd.read_csv(D19 / "fig05_shares.csv", dtype={"level": str}).set_index(["level", "window"])

    def period(key, label, kind, start, end, wave=None, jobs=False, benchmarks=None, on_axis=True):
        d = estabs.loc[end] - estabs.loc[start]
        openings = top.net_openings.loc[start + 1:end].sum()
        p = {
            "key": key, "label": label, "kind": kind, "start": start, "end": end, "on_axis": on_axis,
            "d_estabs": whole(d), "net_openings": whole(openings), "net_inflow": whole(d - openings),
            "share_net_openings": num(100 * openings / d) if d > 0 and openings >= 0 else None,
            "d_emp": whole(emp.loc[end] - emp.loc[start]),
            "share_start": num(share.loc[start]), "share_end": num(share.loc[end]),
        }
        if wave:
            w = waves.loc[("2382", wave)]
            same(w.d_estabs, p["d_estabs"], f"{wave} change in establishments")
            same(w.net_openings, p["net_openings"], f"{wave} net openings")
            same(w.net_inflow, p["net_inflow"], f"{wave} net inflows")
            same(w.d_emp, p["d_emp"], f"{wave} change in employment")
            same(w.emp_share_start, p["share_start"], f"{wave} share at the start", 1e-3)
            same(w.emp_share_end, p["share_end"], f"{wave} share at the end", 1e-3)
            if jobs:
                p["jobs"] = {
                    "reclassified": num(w.share_emp_reclass),
                    "continuing": num(w.share_continuers_net),
                    "openings": num(w.share_births_net),
                }
        if benchmarks:
            p["benchmarks"] = benchmarks
        return p

    def wave_bench(wave):
        return [{"name": name, "share": num(waves.loc[(level, wave), "share_net_openings"])}
                for level, name in (("construction_23", "Construction"), ("economy", "All industries"))]

    def window_bench(window):
        return [{"name": name, "share": num(shares.loc[(level, window), "share"])}
                for level, name in (("construction_23", "Construction"), ("economy", "All industries"))]

    long_run = shares.loc[("2382", "1999-2023")]
    periods = [
        period("rise1", "1997-2001", "Expansion", 1997, 2001, wave="rise_1997_2001", jobs=True),
        period("fall", "2001-2004", "Contraction", 2001, 2004, wave="fall_2001_2004"),
        period("rise2", "2013-2023", "Expansion", 2013, 2023, wave="current_2013_2023", jobs=True,
               benchmarks=wave_bench("current_2013_2023")),
        period("all", "1999-2023", "Whole period", 1998, 2023, benchmarks=window_bench("1999-2023"), on_axis=False),
    ]
    same(long_run.d_estabs, periods[3]["d_estabs"], "1999-2023 change in establishments")
    same(long_run.net_openings, periods[3]["net_openings"], "1999-2023 net openings")
    same(long_run.share, periods[3]["share_net_openings"], "1999-2023 share of net openings", 1e-3)
    same(shares.loc[("construction_23", "2014-2023"), "share"], periods[2]["benchmarks"][0]["share"],
         "construction 2013-2023", 1e-3)
    return {
        "key": "bds_2382",
        "name": "Building equipment contractors",
        "code": "NAICS 2382",
        "source": "Business Dynamics Statistics",
        "unit": "firms",
        "years": years,
        "classes": [{"key": k, "label": label, "large": big} for _, k, label, big in BDS_CLASSES],
        "firms": series["firms"], "estabs": series["estabs"], "emp": series["emp"],
        "seam": None,
        "periods": periods,
        "default_period": "rise2",
        "windows": window_means("bds_2382"),
    }


def susb_scene(industry, key, name, code):
    t = pd.read_csv(D14 / "trades_by_size.csv", dtype={"naics": str})
    t = t[t.industry == industry]
    years = sorted(t.year.unique().tolist())
    series = {m: [] for m in MEASURES}
    for cls, _, _ in SUSB_CLASSES:
        s = t[t.broad_class == cls].set_index("year").loc[years]
        for m in MEASURES:
            series[m].append([whole(v) for v in s[m]])
    total = t[t.broad_class == "total"].set_index("year").loc[years]
    for m in MEASURES:
        gap = max(abs(sum(row[k] for row in series[m]) - total[m].iloc[k]) / total[m].iloc[k] for k in range(len(years)))
        print(f"  {industry} {m}: the size classes add up to the published total within {100 * gap:.3f}%")
    codes = total.naics
    seam = [y for k, y in enumerate(years) if k and codes.iloc[k] != codes.iloc[k - 1]]
    if len(seam) != 1:
        raise SystemExit(f"{industry}: expected one change of industry code, found {seam}")
    return {
        "key": key, "name": name, "code": code,
        "source": "Statistics of US Businesses",
        "unit": "enterprises",
        "years": [int(y) for y in years],
        "classes": [{"key": k, "label": label, "large": big} for k, label, big in SUSB_CLASSES],
        "firms": series["firms"], "estabs": series["estabs"], "emp": series["emp"],
        "seam": {"year": int(seam[0]), "label": f"NAICS 2002 codes from {int(seam[0])}"},
        "periods": [],
        "default_period": None,
        "windows": window_means(industry),
    }


def across_industries():
    ind = pd.read_csv(D16 / "r3_figS04_industries.csv", dtype={"sector": str})
    summary = pd.read_csv(D16 / "r3_figS04_summary.csv").iloc[0]
    change = pd.read_csv(D16 / "c09_staircase_summary.csv").iloc[0]
    table = pd.read_csv(D16 / "r3_prediction_table.csv")
    main = table[table.window_pair == "main"].set_index("prediction").loc["employment_mix"]

    def name(r):
        text = r.label if isinstance(r.label, str) else r.title[0] + r.title[1:].lower()
        return text.replace("'", "’")

    ind = ind.sort_values("actual")
    if int(summary.n) != len(ind):
        raise SystemExit("the industry file and its summary disagree on the number of industries")
    if int((ind.actual > 0).sum()) != int(change.n_gain):
        raise SystemExit("the number of industries with a rise differs between the two files")
    return {
        "early": main.early, "late": main.late,
        "n": int(summary.n), "n_rose": int(change.n_gain),
        "focal_code": 2382,
        "focal_change": num(summary.actual_2382),
        "focal_above_prediction": num(summary.residual_2382),
        "focal_percentile": num(summary.pctile_2382),
        "industries": [{"code": int(r.vcnaics4), "name": name(r), "change": num(r.actual, 3)} for r in ind.itertuples()],
    }


def pct(v, d=1):
    s = f"{v:.{d}f}"
    return (s[1:] if s.startswith("0.") else s) + "%"


def cross_check(data):
    """Compare numbers the web app prints with the manuscript text."""
    text = "\n".join(p.read_text(encoding="utf-8") for p in sorted(MANUSCRIPT_SOURCE.glob("0*.md")))
    scenes = {s["key"]: s for s in data["scenes"]}
    b = scenes["bds_2382"]
    p = {q["key"]: q for q in b["periods"]}

    def share(scene, year, measure):
        k = scene["years"].index(year)
        big = sum(scene[measure][i][k] for i, c in enumerate(scene["classes"]) if c["large"])
        return 100 * big / sum(row[k] for row in scene[measure])

    def under20(scene, year):
        k = scene["years"].index(year)
        small = sum(scene["firms"][i][k] for i, c in enumerate(scene["classes"]) if c["key"] in ("0-4", "1-4", "5-9", "10-19"))
        return 100 * small / sum(row[k] for row in scene["firms"])

    e, h = scenes["electrical"], scenes["plumbing_hvac"]
    rows = [
        (pct(p["rise1"]["share_start"]), "large-firm share of jobs, 1997"),
        (pct(p["rise1"]["share_end"]), "large-firm share of jobs, 2001"),
        (pct(p["fall"]["share_end"]), "large-firm share of jobs, 2004"),
        (pct(p["rise2"]["share_start"]), "large-firm share of jobs, 2013"),
        (pct(p["rise2"]["share_end"]), "large-firm share of jobs, 2023"),
        (str(p["rise1"]["d_estabs"]), "establishments added, 1997-2001"),
        (str(p["rise1"]["net_openings"]), "net openings, 1997-2001"),
        (str(p["rise1"]["net_inflow"]), "net inflows, 1997-2001"),
        (str(-p["fall"]["d_estabs"]), "establishments lost, 2001-2004"),
        (f"{p['rise2']['d_estabs']:,}", "establishments added, 2013-2023"),
        (str(p["rise2"]["net_openings"]), "net openings, 2013-2023"),
        (f"{p['rise2']['net_inflow']:,}", "net inflows, 2013-2023"),
        (pct(p["rise2"]["share_net_openings"]), "net openings as a share of the change, 2013-2023"),
        (pct(p["rise2"]["benchmarks"][0]["share"]), "the same in construction"),
        (pct(p["rise2"]["benchmarks"][1]["share"]), "the same in all industries"),
        (f"{p['rise2']['d_emp']:,}", "jobs added at large firms, 2013-2023"),
        (pct(p["rise2"]["jobs"]["reclassified"]), "reclassified jobs, 2013-2023"),
        (pct(p["rise2"]["jobs"]["continuing"]), "continuing establishments, 2013-2023"),
        (pct(p["rise2"]["jobs"]["openings"]), "openings net of closures, 2013-2023"),
        (f"{p['all']['d_estabs']:,}", "establishments added, 1999-2023"),
        (str(p["all"]["net_openings"]), "net openings, 1999-2023"),
        (pct(p["all"]["share_net_openings"]), "net openings as a share of the change, 1999-2023"),
        (pct(p["all"]["benchmarks"][0]["share"]), "the same in construction"),
        (pct(p["all"]["benchmarks"][1]["share"]), "the same in all industries"),
        (pct(share(e, 2022, "emp")), "electrical, large-enterprise share of jobs, 2022"),
        (pct(share(h, 2022, "emp")), "plumbing, heating, and air-conditioning, the same"),
        (pct(share(e, 2022, "firms")), "electrical, large-enterprise share of enterprises, 2022"),
        (pct(share(h, 2022, "firms")), "plumbing, heating, and air-conditioning, the same"),
        (pct(under20(e, 2003)), "electrical, enterprises under 20 employees, 2003"),
        (pct(under20(e, 2022)), "electrical, enterprises under 20 employees, 2022"),
        (pct(under20(h, 2022)), "plumbing, heating, and air-conditioning, the same, 2022"),
        (str(data["across"]["n_rose"]), "industries with a rise, of 280"),
        (f"{data['across']['focal_above_prediction']:.2f}", "building equipment contractors above the prediction, pp"),
        (f"{data['across']['focal_percentile']:.0f}th", "percentile of that gap"),
    ]
    print("\nCross-check against the manuscript text (value | in text | meaning)")
    missing = 0
    for value, meaning in rows:
        found = value in text
        missing += not found
        print(f"  {value:>9} | {'yes' if found else 'NO '} | {meaning}")
    print(f"  {len(rows) - missing} of {len(rows)} found in the manuscript text")
    return missing


def main():
    OUT.mkdir(exist_ok=True)
    data = {
        "title": TITLE,
        "scenes": [
            bds_scene(),
            susb_scene("electrical", "electrical", "Electrical contractors", "NAICS 238210"),
            susb_scene("plumbing_hvac", "plumbing_hvac", "Plumbing, heating, and air-conditioning contractors",
                       "NAICS 238220"),
        ],
        "across": across_industries(),
    }
    target = OUT / "scene.json"
    target.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=True), encoding="utf-8")
    print(f"wrote {target.name}: {target.stat().st_size / 1024:.0f} KB")
    cross_check(data)


if __name__ == "__main__":
    main()
