"""Maps of what WRMI's antenna assignments change in the app's predictions (validation/impact.ts):
for each transmitter, at a representative December hour on air, the median SNR with the
schedule's antenna (B), with WRMI's (C), and the difference C − B; and an overview of the
differences for every transmitter.

    python validation/plot-impact.py [--quick]   → validation/out/figures/impact-*.png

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

TEXT, MUTED, COAST = "#191919", "#666666", "#555555"
# The app's quality bands (coverage-grid.ts BAND_COLOURS), darker for better on a white page.
LEVEL_EDGES = [3, 9, 17, 27, 37, 200]  # weak, fair, good, very good, excellent (dB in 5 kHz)
LEVEL_COLOURS = ["#88f1e3", "#63ccc0", "#3ba99d", "#00877c", "#00665d"]
LEVEL_NAMES = ["weak", "fair", "good", "very good", "excellent"]
# Diverging blue (C stronger) ↔ red (C weaker), grey midpoint, equal steps per arm.
DELTA_COLOURS = ["#9e1f20", "#ec4647", "#f08a8a", "#f9c4c4", "#efefef", "#b6d5f8", "#6aabf1", "#2370cd", "#0e3d7e"]
DELTA_EDGES = [-60, -10, -6, -3, -1, 1, 3, 6, 10, 60]
FAIR_DB = 9

plt.rcParams.update({"font.size": 8, "axes.edgecolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED})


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
    name = "impact-quick.json" if QUICK else "impact.json"
    d = json.loads((OUT / name).read_text())
    g = d["method"]["grid"]
    step = g["stepDeg"]
    n_lat = round(176 / step) + 1
    n_lon = round(360 / step)
    assert n_lat * n_lon == g["nodes"], (n_lat, n_lon, g["nodes"])
    raw = np.fromfile(OUT / d["maps"]["file"], dtype="<i2")
    maps = {}
    for m in d["maps"]["index"]:
        a = raw[m["offset"] // 2 : m["offset"] // 2 + g["nodes"]].astype(float)
        a[a == -32768] = np.nan
        a /= 100 if m["field"] == "snr" else 10000
        maps[(m["config"], m["tx"], m["hour"], m["field"])] = a.reshape(n_lat, n_lon)
    lats = -88 + step * np.arange(n_lat)
    lons = -180 + step * np.arange(n_lon)
    return d, maps, lats, lons, step


def draw(ax, lats, lons, step, values, cmap, norm, segs, tx):
    ext = [lons[0] - step / 2, lons[-1] + step / 2, lats[0] - step / 2, lats[-1] + step / 2]
    ax.imshow(values, origin="lower", extent=ext, cmap=cmap, norm=norm, interpolation="nearest", aspect="equal")
    ax.add_collection(LineCollection(segs, colors=COAST, linewidths=0.35))
    ax.plot(tx[1], tx[0], marker="o", ms=4, mfc="#f47230", mec=TEXT, mew=0.6)
    ax.set_xlim(-180, 180)
    ax.set_ylim(-80, 85)
    ax.set_xticks([])
    ax.set_yticks([])
    for s in ax.spines.values():
        s.set_color("#cccccc")


def short(antenna):
    """'designation, azimuth, gain, how' → 'designation at azimuth°, gain'."""
    p = [x.strip() for x in antenna.split(",")]
    if len(p) >= 4:
        return f"{', '.join(p[:-3])} at {p[-3]}°, {p[-2]}"
    return antenna


def level_map(snr):
    out = np.full(snr.shape, np.nan)
    for i in range(len(LEVEL_EDGES) - 1):
        out[(snr >= LEVEL_EDGES[i]) & (snr < LEVEL_EDGES[i + 1])] = i
    return out


def main():
    d, maps, lats, lons, step = load()
    FIG.mkdir(parents=True, exist_ok=True)
    segs = coastlines()
    tx = (27.46, -80.93)
    lv_cmap = ListedColormap(LEVEL_COLOURS)
    lv_norm = BoundaryNorm(np.arange(-0.5, 5.5, 1), lv_cmap.N)
    dl_cmap = ListedColormap(DELTA_COLOURS)
    dl_norm = BoundaryNorm(DELTA_EDGES, dl_cmap.N)
    picks = []
    for t in d["perTx"]:
        n = t["transmitter"]
        hours = sorted({h for (c, x, h, f) in maps if x == n and c == "C"})
        on = t.get("onAir", {}).get("dec") or hours
        # The on-air hour where WRMI's configuration reaches "fair" over the largest area.
        w = np.cos(np.radians(lats))[:, None]
        area = {h: float(np.nansum((maps[("C", n, h, "snr")] >= FAIR_DB) * w)) for h in on if ("C", n, h, "snr") in maps}
        if not area:
            continue
        h = max(area, key=area.get)
        b, c = maps[("B", n, h, "snr")], maps[("C", n, h, "snr")]
        useful = (np.fmax(b, c) >= FAIR_DB)
        delta = np.where(useful, c - b, np.nan)
        picks.append((t, h, delta))
        fig, axes = plt.subplots(1, 3, figsize=(13, 3.0), constrained_layout=True)
        draw(axes[0], lats, lons, step, level_map(b), lv_cmap, lv_norm, segs, tx)
        axes[0].set_title(f"Schedule's antenna (published app):\n{short(t['antennaB'])}", fontsize=7.5, color=TEXT, loc="left")
        draw(axes[1], lats, lons, step, level_map(c), lv_cmap, lv_norm, segs, tx)
        axes[1].set_title(f"WRMI's assignment (this version):\n{short(t['antennaC'])}", fontsize=7.5, color=TEXT, loc="left")
        draw(axes[2], lats, lons, step, delta, dl_cmap, dl_norm, segs, tx)
        axes[2].set_title("Median SNR with WRMI's antenna\nminus with the schedule's (dB)", fontsize=7.5, color=TEXT, loc="left")
        fig.suptitle(
            f"TX {n}, {t['khz']} kHz, {d['method']['days'][0]['date']} {h:02d}:30 UTC, on air "
            f"({t['onAirHoursDec']} h that day); quality of the median SNR in 5 kHz",
            fontsize=9,
            color=TEXT,
            x=0.005,
            y=1.07,
            ha="left",
        )
        sm = plt.cm.ScalarMappable(norm=lv_norm, cmap=lv_cmap)
        cb = fig.colorbar(sm, ax=axes[:2], orientation="horizontal", fraction=0.06, pad=0.02, aspect=50, ticks=range(5))
        cb.ax.set_xticklabels([f"{nm} ≥{e} dB" for nm, e in zip(LEVEL_NAMES, LEVEL_EDGES)])
        cb.outline.set_visible(False)
        sm2 = plt.cm.ScalarMappable(norm=dl_norm, cmap=dl_cmap)
        cb2 = fig.colorbar(sm2, ax=axes[2], orientation="horizontal", fraction=0.06, pad=0.02, aspect=25, ticks=DELTA_EDGES[1:-1])
        cb2.outline.set_visible(False)
        cb2.ax.set_xlabel("blank: neither reaches fair (9 dB)", fontsize=7, color=MUTED)
        fig.savefig(FIG / f"impact-tx{n}.png", dpi=140, bbox_inches="tight")
        plt.close(fig)
        print(f"figures/impact-tx{n}.png ({h:02d} UTC)")

    # Overview: the differences of every transmitter.
    cols = 3
    rows = -(-len(picks) // cols)
    fig, axes = plt.subplots(rows, cols, figsize=(12, 2.05 * rows + 0.6), constrained_layout=True)
    for ax in axes.flat:
        ax.set_visible(False)
    for ax, (t, h, delta) in zip(axes.flat, picks):
        ax.set_visible(True)
        draw(ax, lats, lons, step, delta, dl_cmap, dl_norm, segs, tx)
        ax.set_title(f"TX {t['transmitter']}, {t['khz']} kHz, {t['azimuthDeg']}°, {h:02d}:30 UTC: {t['antennaName']}", fontsize=7.5, color=TEXT, loc="left")
    sm2 = plt.cm.ScalarMappable(norm=dl_norm, cmap=dl_cmap)
    cb = fig.colorbar(sm2, ax=axes, orientation="horizontal", fraction=0.025, pad=0.01, aspect=60, ticks=DELTA_EDGES[1:-1])
    cb.outline.set_visible(False)
    cb.ax.set_xlabel(
        "Median SNR with WRMI's antenna − with the schedule's (dB); blue: stronger with WRMI's. Blank: neither reaches fair (9 dB in 5 kHz).",
        fontsize=8,
        color=TEXT,
    )
    fig.savefig(FIG / "impact-overview.png", dpi=130)
    plt.close(fig)
    print("figures/impact-overview.png")


if __name__ == "__main__":
    main()
