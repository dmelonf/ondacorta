"""Figures of validation 8.2 (validation/configurations.ts): for each transmitter, the mean SNR
difference between Onda Corta now (C) and standard VOACAP (A), split exactly into its three terms
(antenna code Bt − A, information D − Bt, engine and tabulation C − D), all over one common set of
cells (any configuration at least "fair"), so that the means add; and, for two circuits, the
median SNR hour by hour under A, B, C and D.

    python validation/plot-configurations.py   → validation/out/figures/config-*.png

Needs matplotlib and numpy (a local virtual environment; not a dependency of the website).
"""
import json
import pathlib

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "validation" / "out"
FIG = OUT / "figures"
FIG.mkdir(parents=True, exist_ok=True)

WRMI = "#257de0"  # C and D: WRMI's assignments
SCHEDULE = "#f47230"  # B: the schedule's designations, the app's code
VOACAP = "#00b894"  # A: the schedule's designations, VOACAP's own antenna code
TEXT, MUTED, GRID = "#191919", "#666666", "#e4e4e4"
plt.rcParams.update(
    {
        "font.size": 8,
        "axes.edgecolor": MUTED,
        "axes.labelcolor": TEXT,
        "xtick.color": MUTED,
        "ytick.color": MUTED,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.grid": True,
        "grid.color": GRID,
        "grid.linewidth": 0.6,
        "legend.frameon": False,
    }
)

summary = json.loads((OUT / "configurations.json").read_text())
cells = json.loads((OUT / "configurations-cells.json").read_text())
txs = summary["transmitters"]
FLOOR = -40


def common(c):
    """The common mask: any of the five configurations at least "fair" (9 dB in 5 kHz)."""
    return max(c[k]["snr"] for k in ("A", "B", "C", "D", "Bt")) >= 9


def decomposition():
    """Mean and 5–95 % of each term over the common mask, per transmitter: the means add exactly."""
    terms = [("Bt", "A", "antenna code (Bt − A)", VOACAP), ("D", "Bt", "information (D − Bt)", WRMI), ("C", "D", "engine and tabulation (C − D)", "#a8a8a8")]
    fig, ax = plt.subplots(figsize=(7.2, 4.2), constrained_layout=True)
    rows = []
    for t in txs:
        sel = [c for c in cells if c["tx"] == t["tx"] and common(c)]
        stats = []
        for x, y, _, _ in terms:
            d = np.array([c[x]["snr"] - c[y]["snr"] for c in sel])
            stats.append((np.mean(d), np.percentile(d, 5), np.percentile(d, 95)))
        tot = np.array([c["C"]["snr"] - c["A"]["snr"] for c in sel])
        rows.append((t, stats, (np.mean(tot), np.percentile(tot, 5), np.percentile(tot, 95))))
        assert abs(sum(s[0] for s in stats) - np.mean(tot)) < 1e-9
    n = len(rows)
    for i, (t, stats, tot) in enumerate(rows):
        y0 = n - 1 - i
        for k, ((m, lo, hi), (_, _, label, colour)) in enumerate(zip(stats, terms)):
            y = y0 + 0.27 - 0.16 * k
            ax.plot([lo, hi], [y, y], color=colour, lw=1.2, alpha=0.6, solid_capstyle="round")
            ax.plot([m], [y], "o", ms=4.5, color=colour, mec="white", mew=0.8, label=label if i == 0 else None)
        y = y0 - 0.27
        ax.plot([tot[1], tot[2]], [y, y], color=TEXT, lw=1.0, solid_capstyle="round")
        ax.plot([tot[0]], [y], "D", ms=4, color=TEXT, mec="white", mew=0.8, label="Onda Corta now − standard VOACAP (C − A)" if i == 0 else None)
    ax.axvline(0, color=MUTED, lw=0.8)
    ax.set_yticks(range(n))
    ax.set_yticklabels([f"TX {t['tx']}, {t['khz']} kHz\n{t['designationB'].split('/')[0]} → {t['operatorModel'].replace('WYFR rhombic', 'rhombic')}" for t, _, _ in rows][::-1], fontsize=6.5)
    ax.set_xlabel("Mean SNR difference (dB in 5 kHz) over cells where any configuration reaches fair; bars: 5th–95th percentile")
    ax.set_xlim(-16, 16)
    ax.grid(axis="y", visible=False)
    ax.legend(loc="lower center", bbox_to_anchor=(0.5, 1.0), ncol=2, fontsize=7)
    fig.savefig(FIG / "config-decomposition.png", dpi=200)
    plt.close(fig)


def hourly(tx, rx, month=12, ssn=60):
    sel = sorted((c for c in cells if c["tx"] == tx and c["rx"] == rx and c["month"] == month and c["ssn"] == ssn), key=lambda c: c["hour"] % 24)
    t = next(t for t in txs if t["tx"] == tx)
    hours = [c["hour"] % 24 for c in sel]
    fig, ax = plt.subplots(figsize=(7.2, 2.8), constrained_layout=True)
    series = [
        ("A", "standard VOACAP, its own antennas", VOACAP, "-", 1.6),
        ("B", "Onda Corta, schedule's antenna (published app)", SCHEDULE, "-", 1.6),
        ("C", "Onda Corta, WRMI's assignment (this version)", WRMI, "-", 1.6),
        ("D", "voacapl, the same pattern as C", "#0e3d7e", (0, (2, 2)), 1.0),
    ]
    for k, label, colour, ls, lw in series:
        ax.plot(hours, [c[k]["snr"] for c in sel], color=colour, ls=ls, lw=lw, label=f"{k}: {label}")
    for edge, name in [(9, "fair"), (17, "good"), (27, "very good")]:
        ax.axhline(edge, color=MUTED, lw=0.5, ls=":")
        ax.text(23.6, edge + 0.5, name, fontsize=6, color=MUTED, ha="right")
    ax.set_xlim(0, 23)
    ax.set_ylim(FLOOR, max(40, max(max(c[k]["snr"] for c in sel) for k in "ABCD") + 3))
    ax.set_xticks(range(0, 24, 3))
    ax.set_xlabel("UTC hour")
    ax.set_ylabel("Median SNR (dB in 5 kHz)")
    ax.set_title(f"TX {tx}, {t['khz']} kHz, to {rx} ({sel[0]['km']} km), December, SSN {ssn}", fontsize=8.5, color=TEXT, loc="left")
    ax.legend(loc="upper left", fontsize=6.5, ncol=2)
    name = rx.lower().replace(" ", "-").replace("ã", "a").replace("°", "")
    fig.savefig(FIG / f"config-hourly-tx{tx}-{name}.png", dpi=200)
    plt.close(fig)


decomposition()
hourly(7, "São Paulo")
hourly(12, "Buenos Aires")
hourly(9, "Heidelberg")
print("figures/config-*.png")
