"""The app's reliability against VOACAP's own (validation/reliability-compare.ts): the difference,
in percentage points, against VOACAP's reliability, for the stations whose power the schedules
document (left) and for those whose power is uncertain or assumed (right).

    python validation/plot-reliability.py   → validation/out/figures/reliability-compare.png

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
TEXT, MUTED, GRID = "#191919", "#666666", "#e4e4e4"
INK = "#2370cd"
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
    }
)

d = json.loads((OUT / "reliability-compare.json").read_text())
p = np.array(d["points"], dtype=float)  # group, VOACAP's reliability, the app's, SNR
groups = [  # reliability-compare.ts GROUPS: 0 WRMI, 1–2 power documented, 3–4 uncertain or assumed
    ("Power documented (σ = 0), WRMI included", np.isin(p[:, 0], [0, 1, 2])),
    ("Power uncertain or assumed", np.isin(p[:, 0], [3, 4])),
]
fig, axes = plt.subplots(1, 2, figsize=(8.4, 3.2), sharey=True, constrained_layout=True)
for ax, (title, sel) in zip(axes, groups):
    x, y = 100 * p[sel, 1], 100 * (p[sel, 2] - p[sel, 1])
    ax.scatter(x, y, s=2, color=INK, alpha=0.08, lw=0, rasterized=True)
    ax.axhline(0, color=MUTED, lw=0.8)
    ax.set_xlim(-2, 102)
    ax.set_ylim(-25, 25)
    ax.set_xlabel("VOACAP's reliability (%)")
    ax.set_title(f"{title}: {sel.sum():,} transmissions", fontsize=8, color=TEXT, loc="left")
axes[0].set_ylabel("app's − VOACAP's reliability (percentage points)")
fig.savefig(FIG / "reliability-compare.png", dpi=160)
print("figures/reliability-compare.png")
