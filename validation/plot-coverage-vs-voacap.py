"""Maps of standard VOACAP against Onda Corta (validation/coverage-vs-voacap.ts), and the maps of
the WRMI-facing summary:

  cvv-tx{N}.png        for one representative on-air hour: median-SNR quality under standard
                       VOACAP with the schedule's antenna (A) and under Onda Corta with WRMI's
                       (C), their difference in dB; VOACAP's reliability under both and its
                       difference in percentage points;
  cvv-mar-del-plata.png  hour by hour at Mar del Plata, every transmitter: A, B (the published
                       app) and C;
  cvv-summary.png      per transmitter, C − A over its on-air hours (area-weighted mean and the
                       5th to 95th percentile), world and South America;
  wrmi-tx{N}.png       Onda Corta with WRMI's antenna at up to three on-air hours: quality and the
                       share of days with fair or better reception.

The hours are chosen by a fixed rule, not by the result: the midpoint of each block of
consecutive on-air hours, and for blocks longer than 8 h two hours (at a quarter and three
quarters of the block); the 24-hour transmissions at 00, 08 and 16 UTC.

    python validation/plot-coverage-vs-voacap.py [--quick]   → validation/out/figures/

Needs matplotlib and numpy (a local virtual environment; not a dependency of the website).
"""
import json
import pathlib
import re
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.collections import LineCollection  # noqa: E402
from matplotlib.colors import BoundaryNorm, ListedColormap  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "validation" / "out"
FIG = OUT / "figures"
QUICK = "--quick" in sys.argv

TEXT, MUTED, COAST, GRID = "#191919", "#666666", "#555555", "#e4e4e4"
# The app's quality bands, darker for better on a white page (as plot-impact.py).
LEVEL_EDGES = [3, 9, 17, 27, 37, 200]
LEVEL_COLOURS = ["#88f1e3", "#63ccc0", "#3ba99d", "#00877c", "#00665d"]
LEVEL_NAMES = ["weak", "fair", "good", "very good", "excellent"]
# Share of days with fair or better reception: one hue, light to dark.
REL_EDGES = [10, 30, 50, 70, 90, 100.01]
REL_COLOURS = ["#e5dcf7", "#c3b0ee", "#9a7fdd", "#6f52c2", "#4a2f93"]  # violet, apart from the differences' blue
# Differences: blue where Onda Corta (C) is stronger, red where standard VOACAP (A) is; grey midpoint.
DELTA_COLOURS = ["#9e1f20", "#ec4647", "#f08a8a", "#f9c4c4", "#efefef", "#b6d5f8", "#6aabf1", "#2370cd", "#0e3d7e"]
DELTA_DB = [-80, -10, -6, -3, -1, 1, 3, 6, 10, 80]
DELTA_PP = [-101, -40, -20, -10, -5, 5, 10, 20, 40, 101]
# Series: standard VOACAP, published app, Onda Corta now (as plot-configurations.py).
SERIES = {"A": ("#00b894", "Standard VOACAP, schedule's antenna"), "B": ("#f2a600", "Onda Corta, schedule's antenna (published app)"), "C": ("#2370cd", "Onda Corta, WRMI's antenna")}
FAIR_DB = 9
TX_SITE = (27.46, -80.93)
CROP = {"lon": (-180, 60), "lat": (-60, 78)}
FOCUS = [7, 2, 8, 12, 9, 10, 14]

plt.rcParams.update(
    {
        "font.size": 8,
        "axes.edgecolor": MUTED,
        "xtick.color": MUTED,
        "ytick.color": MUTED,
        "axes.labelcolor": TEXT,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "legend.frameon": False,
    }
)


def coastlines():
    """Natural Earth outline of the app (public/geo/world.json): x = longitude, y = −latitude."""
    d = json.loads((ROOT / "public" / "geo" / "world.json").read_text())["d"]
    segs, cur = [], []
    for cmd, args in re.findall(r"([MLZ])([^MLZ]*)", d):
        nums = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", args)]
        if cmd == "M":
            if len(cur) > 1:
                segs.append(cur)
            cur = [(nums[0], -nums[1])]
            nums = nums[2:]
        if cmd in "ML":
            cur += [(nums[i], -nums[i + 1]) for i in range(0, len(nums) - 1, 2)]
        if cmd == "Z" and cur:
            cur.append(cur[0])
            segs.append(cur)
            cur = []
    if len(cur) > 1:
        segs.append(cur)
    return segs


def load():
    name = "coverage-vs-voacap-quick.json" if QUICK else "coverage-vs-voacap.json"
    d = json.loads((OUT / name).read_text())
    m = d["maps"]
    step = m["stepDeg"]
    n_lat, n_lon = round(176 / step) + 1, round(360 / step)
    assert n_lat * n_lon == m["nodes"]
    raw = np.fromfile(OUT / m["file"], dtype="<i2")
    maps = {}
    for e in m["index"]:
        a = raw[e["offset"] // 2 : e["offset"] // 2 + m["nodes"]].astype(float)
        a[a == -32768] = np.nan
        a /= 100 if e["field"] == "snr" else 100  # reliability × 10000 → percent
        maps[(e["config"], e["tx"], e["hour"], e["field"])] = a.reshape(n_lat, n_lon)
    lats = -88 + step * np.arange(n_lat)
    lons = -180 + step * np.arange(n_lon)
    return d, maps, lats, lons, step


def blocks(on):
    """Blocks of consecutive on-air hours (across midnight), longest first."""
    s = set(on)
    if len(s) == 24:
        return [list(range(24))]
    out = []
    for h in sorted(s):
        if (h - 1) % 24 in s:
            continue
        b = [h]
        while (b[-1] + 1) % 24 in s:
            b.append((b[-1] + 1) % 24)
        out.append(b)
    return sorted(out, key=len, reverse=True)


def hours_for(on, most):
    """The rule of the module docstring, at most `most` hours, longest blocks first."""
    bs = blocks(on)
    if len(bs) == 1 and len(bs[0]) == 24:
        return [0, 8, 16][:most]
    picks = []
    for b in bs:
        if len(b) > 8:
            picks += [b[len(b) // 4], b[(3 * len(b)) // 4]]
        else:
            picks.append(b[(len(b) - 1) // 2])
    return sorted(picks[:most])


def draw(ax, lats, lons, step, values, cmap, norm, segs):
    ext = [lons[0] - step / 2, lons[-1] + step / 2, lats[0] - step / 2, lats[-1] + step / 2]
    ax.imshow(values, origin="lower", extent=ext, cmap=cmap, norm=norm, interpolation="nearest", aspect="equal")
    ax.add_collection(LineCollection(segs, colors=COAST, linewidths=0.35))
    ax.plot(TX_SITE[1], TX_SITE[0], marker="o", ms=4, mfc="#f47230", mec=TEXT, mew=0.6)
    ax.set_xlim(*CROP["lon"])
    ax.set_ylim(*CROP["lat"])
    ax.set_xticks([])
    ax.set_yticks([])
    for s in ax.spines.values():
        s.set_visible(True)
        s.set_color("#cccccc")


def level_map(snr):
    out = np.full(snr.shape, np.nan)
    for i in range(len(LEVEL_EDGES) - 1):
        out[(snr >= LEVEL_EDGES[i]) & (snr < LEVEL_EDGES[i + 1])] = i
    return out


def rel_map(rel):
    return np.where(rel >= REL_EDGES[0], rel, np.nan)


LV = (ListedColormap(LEVEL_COLOURS), BoundaryNorm(np.arange(-0.5, 5.5, 1), 5))
RL = (ListedColormap(REL_COLOURS), BoundaryNorm(REL_EDGES, 5))
DB = (ListedColormap(DELTA_COLOURS), BoundaryNorm(DELTA_DB, 9))
PP = (ListedColormap(DELTA_COLOURS), BoundaryNorm(DELTA_PP, 9))


def colourbar(fig, ax, cmap_norm, ticks, labels=None, label=None, aspect=40):
    sm = plt.cm.ScalarMappable(norm=cmap_norm[1], cmap=cmap_norm[0])
    cb = fig.colorbar(sm, ax=ax, orientation="horizontal", fraction=0.06, pad=0.03, aspect=aspect, ticks=ticks)
    if labels:
        cb.ax.set_xticklabels(labels)
    cb.ax.tick_params(labelsize=7, length=0)
    cb.outline.set_visible(False)
    if label:
        cb.ax.set_xlabel(label, fontsize=7, color=MUTED)
    return cb


def level_bar(fig, ax):
    colourbar(fig, ax, LV, range(5), [f"{nm} ≥{e}" for nm, e in zip(LEVEL_NAMES, LEVEL_EDGES)], "quality of the median SNR (dB in 5 kHz); blank: below weak", aspect=50)


def rel_bar(fig, ax, label="share of days in the month with fair or better reception; blank: under 10 %"):
    colourbar(fig, ax, RL, [10, 30, 50, 70, 90], ["10 %", "30 %", "50 %", "70 %", "90 %"], label, aspect=50)


def antenna_labels(t):
    return f"{t['designationA']} at {t['beamA']:g}°", f"{t['modelC']} at {t['beamC']:g}°"


def comparison(d, maps, lats, lons, step, segs, t, h):
    n = t["tx"]
    a_s, c_s = maps[("A", n, h, "snr")], maps[("C", n, h, "snr")]
    a_r, c_r = maps[("A", n, h, "rel")], maps[("C", n, h, "rel")]
    useful = np.fmax(a_s, c_s) >= FAIR_DB
    lab_a, lab_c = antenna_labels(t)
    fig, axes = plt.subplots(2, 3, figsize=(12.5, 5.6), constrained_layout=True)
    draw(axes[0, 0], lats, lons, step, level_map(a_s), *LV, segs)
    axes[0, 0].set_title(f"Standard VOACAP, schedule's antenna\n{lab_a}", fontsize=7.5, color=TEXT, loc="left")
    draw(axes[0, 1], lats, lons, step, level_map(c_s), *LV, segs)
    axes[0, 1].set_title(f"Onda Corta, WRMI's antenna\n{lab_c}", fontsize=7.5, color=TEXT, loc="left")
    draw(axes[0, 2], lats, lons, step, np.where(useful, c_s - a_s, np.nan), *DB, segs)
    axes[0, 2].set_title("Median SNR, Onda Corta minus standard VOACAP (dB)\nwhere either reaches fair", fontsize=7.5, color=TEXT, loc="left")
    draw(axes[1, 0], lats, lons, step, rel_map(a_r), *RL, segs)
    axes[1, 0].set_title("Standard VOACAP: reliability", fontsize=7.5, color=TEXT, loc="left")
    draw(axes[1, 1], lats, lons, step, rel_map(c_r), *RL, segs)
    axes[1, 1].set_title("Onda Corta: reliability (VOACAP's, from its deciles)", fontsize=7.5, color=TEXT, loc="left")
    draw(axes[1, 2], lats, lons, step, np.where(useful, c_r - a_r, np.nan), *PP, segs)
    axes[1, 2].set_title("Reliability, Onda Corta minus standard VOACAP\n(percentage points), where either reaches fair", fontsize=7.5, color=TEXT, loc="left")
    level_bar(fig, axes[0, :2])
    colourbar(fig, axes[0, 2], DB, DELTA_DB[1:-1], label="blue: stronger in Onda Corta", aspect=25)
    rel_bar(fig, axes[1, :2], "reliability: share of days in the month with fair or better reception (≥ 9 dB in 5 kHz); blank: under 10 %")
    colourbar(fig, axes[1, 2], PP, DELTA_PP[1:-1], label="blue: higher in Onda Corta", aspect=25)
    m = d["method"]
    fig.suptitle(f"TX {n}, {t['khz']} kHz, {h:02d}:00 UTC, December, SSN {m['ssn']}, {m['powerKw']} kW; on air at this hour", fontsize=9, color=TEXT, x=0.005, ha="left")
    fig.savefig(FIG / f"cvv-tx{n}.png", dpi=140, bbox_inches="tight")
    plt.close(fig)
    print(f"figures/cvv-tx{n}.png ({h:02d} UTC)")


def mar_del_plata(d):
    rows = d["marDelPlata"]
    fig, axes = plt.subplots(4, 4, figsize=(10.5, 8.2), sharex=True, constrained_layout=True)
    for ax in axes.flat:
        ax.set_visible(False)
    for ax, r in zip(axes.flat, rows):
        ax.set_visible(True)
        hs = [x["hour"] for x in r["hours"]]
        order = np.argsort(hs)
        # Values at whole hours (H:00); 00 UTC repeated at 24 to close the day.
        x = np.append(np.array(hs)[order], 24)
        for h in r["onAir"]:
            ax.axvspan(h, h + 1, color="#f2f2f2", lw=0)  # the on-air hour H:00–H+1:00
        for k in ["A", "B", "C"]:
            y = np.array([v[k]["snr"] for v in r["hours"]])[order]
            ax.plot(x, np.append(y, y[0]), color=SERIES[k][0], lw=1.6 if k != "B" else 1.1, ls="-" if k != "B" else "--")
        ax.axhline(FAIR_DB, color=MUTED, lw=0.6, ls=":")
        ax.set_ylim(-42, 52)
        ax.set_xlim(0, 24)
        ax.set_xticks([0, 6, 12, 18, 24])
        ax.tick_params(labelbottom=True)
        ax.grid(True, color=GRID, lw=0.5)
        ax.set_title(f"TX {r['tx']}, {r['khz']} kHz", fontsize=8, color=TEXT, loc="left")
    for ax in axes[:, 0]:
        ax.set_ylabel("median SNR (dB in 5 kHz)")
    for ax in axes.flat:
        if ax.get_visible() and ax.has_data():
            ax.set_xlabel("UTC", fontsize=7)
    spare = [ax for ax in axes.flat if not ax.get_visible()]
    if spare:
        ax = spare[0]
        ax.set_visible(True)
        ax.axis("off")
        for k in ["A", "B", "C"]:
            ax.plot([], [], color=SERIES[k][0], lw=1.6 if k != "B" else 1.1, ls="-" if k != "B" else "--", label=SERIES[k][1])
        ax.fill_between([], [], color="#f2f2f2", label="on air (December)")
        ax.plot([], [], color=MUTED, lw=0.6, ls=":", label="fair (9 dB)")
        ax.legend(loc="center left", fontsize=7.5).set_in_layout(False)
    m = d["method"]
    fig.suptitle(f"Mar del Plata: hour by hour, December, SSN {m['ssn']}, {m['powerKw']} kW", fontsize=9, color=TEXT, x=0.005, ha="left")
    fig.savefig(FIG / "cvv-mar-del-plata.png", dpi=140)
    plt.close(fig)
    print("figures/cvv-mar-del-plata.png")


def summary(d):
    rows = d["perTx"] + [{"tx": None, "cMinusA": d["fleet"]}]
    fig, axes = plt.subplots(1, 2, figsize=(9.5, 4.0), sharey=True, sharex=True, constrained_layout=True)
    y = np.arange(len(rows))[::-1].astype(float)
    y[-1] -= 0.6  # the fleet row, set apart
    for ax, region, title in [(axes[0], "world", "World"), (axes[1], "southAmerica", "South America")]:
        for yi, r in zip(y, rows):
            s = r["cMinusA"].get(region)
            if not s:
                continue
            st = s["snrDb"]
            ax.plot([st["p05"], st["p95"]], [yi, yi], color="#b6b6b6", lw=2.2, solid_capstyle="round")
            ax.plot(st["mean"], yi, "o", ms=6, color=SERIES["C"][0], mec="white", mew=0.8)
            ax.plot(st["median"], yi, "|", ms=9, mew=1.6, color=TEXT)
        ax.axvline(0, color=MUTED, lw=0.8)
        ax.axhline(y[-1] + 0.8, color=GRID, lw=0.8)
        ax.set_title(title, fontsize=8.5, color=TEXT, loc="left")
        ax.set_xlabel("median SNR, Onda Corta − standard VOACAP (dB)")
        ax.grid(True, axis="x", color=GRID, lw=0.5)
    axes[0].set_yticks(y)
    axes[0].set_yticklabels(
        [f"TX {r['tx']}, {r['khz']} kHz, {r['modelC'].replace('WYFR rhombic', 'WYFR')}" for r in rows[:-1]] + ["all 13 transmitters"],
        fontsize=7.5,
    )
    handles = [
        plt.Line2D([], [], marker="o", ls="", color=SERIES["C"][0], label="mean (area-weighted)"),
        plt.Line2D([], [], marker="|", ls="", color=TEXT, mew=1.6, ms=9, label="median"),
        plt.Line2D([], [], color="#b6b6b6", lw=2.2, label="5th–95th percentile"),
    ]
    fig.legend(handles=handles, loc="outside upper right", ncol=3, fontsize=7.5)
    fig.savefig(FIG / "cvv-summary.png", dpi=140)
    plt.close(fig)
    print("figures/cvv-summary.png")


def wrmi_pages(d, maps, lats, lons, step, segs):
    for t in d["perTx"]:
        n = t["tx"]
        hours = hours_for(t["onAirHours"], 3)
        fig, axes = plt.subplots(len(hours), 2, figsize=(10.5, 2.75 * len(hours) + 0.9), constrained_layout=True, squeeze=False)
        for row, h in zip(axes, hours):
            draw(row[0], lats, lons, step, level_map(maps[("C", n, h, "snr")]), *LV, segs)
            row[0].set_title(f"{h:02d}:00 UTC: reception quality (median)", fontsize=8, color=TEXT, loc="left")
            draw(row[1], lats, lons, step, rel_map(maps[("C", n, h, "rel")]), *RL, segs)
            row[1].set_title(f"{h:02d}:00 UTC: days with fair or better reception", fontsize=8, color=TEXT, loc="left")
        level_bar(fig, axes[-1, 0])
        rel_bar(fig, axes[-1, 1])
        fig.savefig(FIG / f"wrmi-tx{n}.png", dpi=150, bbox_inches="tight")
        plt.close(fig)
        print(f"figures/wrmi-tx{n}.png ({', '.join(f'{h:02d}' for h in hours)} UTC)")


def main():
    d, maps, lats, lons, step = load()
    FIG.mkdir(parents=True, exist_ok=True)
    segs = coastlines()
    by_tx = {t["tx"]: t for t in d["perTx"]}
    for n in FOCUS:
        t = by_tx[n]
        comparison(d, maps, lats, lons, step, segs, t, hours_for(t["onAirHours"], 1)[0])
    mar_del_plata(d)
    summary(d)
    wrmi_pages(d, maps, lats, lons, step, segs)


if __name__ == "__main__":
    main()
