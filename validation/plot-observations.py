"""Figure of validation 8.3 (validation/observations.ts): the four 516s seen from behind at Itajaí,
00–03 UTC. Top row: the observed contrast of each day (dB over the local background; not an SNR).
Bottom row: the median SNR predicted under B, C and the 516's front-to-back variants.

    python validation/plot-observations.py   → validation/out/figures/obs-itajai-516.png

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

WRMI, SCHEDULE = "#257de0", "#f47230"
VARIANT = ["#00b894", "#f2a600"]
TEXT, MUTED, GRID = "#191919", "#666666", "#e4e4e4"
plt.rcParams.update(
    {
        "font.size": 7.5,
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

d = json.loads((OUT / "observations.json").read_text())
per = {(p["rx"], p["tx"]): p for p in d["perTx"]}
TXS = [11, 8, 12, 5]
HOURS = [0, 1, 2, 3]
SERIES = [("B", "B: schedule's antenna", SCHEDULE, "-"), ("C", "C: WRMI's assignment (FTBR 14 dB)", WRMI, "-"), ("516-ftbr20", "FTBR 20 dB", VARIANT[0], "--"), ("516-ftbr25", "FTBR 25 dB", VARIANT[1], "--")]

fig, axes = plt.subplots(2, len(TXS), figsize=(7.2, 4.0), sharex=True, constrained_layout=True)
rng = np.random.default_rng(1)
for j, tx in enumerate(TXS):
    p = per[("br", tx)]
    rows = {h["hourUtc"]: h for h in p["byHour"]}
    top, bottom = axes[0][j], axes[1][j]
    for h in HOURS:
        if h not in rows:
            continue
        obs = np.array(rows[h]["obsDb"])
        x = h + rng.uniform(-0.12, 0.12, len(obs))
        det = obs >= 10
        top.plot(x[~det], obs[~det], "o", ms=3.2, color=MUTED, mec="white", mew=0.5)
        top.plot(x[det], obs[det], "o", ms=3.2, color=TEXT, mec="white", mew=0.5)
    top.axhline(10, color=MUTED, lw=0.6, ls=":")
    top.set_ylim(-5, 40)
    top.set_title(f"TX {tx}, {p['khz']} kHz\n{p['bearingOffBeamDeg']}° off the beam", fontsize=7, color=TEXT, loc="left")
    hs = [h for h in HOURS if h in rows]
    for key, label, colour, ls in SERIES:
        bottom.plot(hs, [rows[h]["medianSnrDb"][key] for h in hs], color=colour, ls=ls, lw=1.4, marker="o", ms=2.5, label=label)
    bottom.axhline(9, color=MUTED, lw=0.6, ls=":")
    bottom.set_ylim(-15, 25)
    bottom.set_xticks(HOURS)
    bottom.set_xlabel("UTC hour")
    if j == 0:
        top.set_ylabel("Observed contrast (dB)\n(dots: days; dark: ≥ 10 dB)")
        bottom.set_ylabel("Predicted median SNR\n(dB in 5 kHz)")
handles, labels = axes[1][0].get_legend_handles_labels()
fig.legend(handles, labels, loc="lower center", bbox_to_anchor=(0.5, 1.0), ncol=4, fontsize=7)
fig.savefig(FIG / "obs-itajai-516.png", dpi=200, bbox_inches="tight")
print("figures/obs-itajai-516.png")
