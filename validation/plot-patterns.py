"""Figures of the WRMI transmitting antenna patterns (validation/out/pattern-cuts.json, written by
validation/pattern-cuts.ts): for each transmitter, the gain against elevation along the beam and
against azimuth at WRMI's take-off angle, for the schedule's antenna (what the app uses now) and
WRMI's assignment (the model being validated), with the open model choices of that antenna.

    python validation/plot-patterns.py   → validation/out/figures/pattern-tx<N>.png

Needs matplotlib and numpy (a local virtual environment; not a dependency of the website).
"""
import json
import pathlib

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "validation" / "out"
FIG = OUT / "figures"

# Reference palette (dataviz skill, light mode): categorical slots in fixed order.
WRMI = "#257de0"  # slot 1: WRMI's assignment
SCHEDULE = "#f47230"  # slot 2: the schedule's antenna
VARIANT = ["#00b894", "#f2a600"]  # slots 3–4: model choices
TEXT, MUTED, GRID = "#191919", "#666666", "#e4e4e4"

plt.rcParams.update(
    {
        "font.size": 9,
        "axes.edgecolor": MUTED,
        "axes.labelcolor": TEXT,
        "xtick.color": MUTED,
        "ytick.color": MUTED,
        "axes.grid": True,
        "grid.color": GRID,
        "grid.linewidth": 0.6,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "legend.frameon": False,
    }
)


def main():
    d = json.loads((OUT / "pattern-cuts.json").read_text())
    el = d["elevationDeg"]
    az = d["relativeAzimuthDeg"]
    FIG.mkdir(parents=True, exist_ok=True)
    for t in d["transmitters"]:
        s, o = t["schedule"]["cuts"], t["operator"]["cuts"]
        # The variants that change the pattern drawn (the 611's FTBR changes only the back).
        variants = [v for v in t["variants"] if v["cuts"] and v["cuts"]["key"] != o["key"]][:2]
        top = max(s["maxGainDbi"], o["maxGainDbi"], *(v["cuts"]["maxGainDbi"] for v in variants)) if variants else max(s["maxGainDbi"], o["maxGainDbi"])
        ylim = (top - 35, top + 3)
        take_off = round(o["maxElevationDeg"])
        fig, (a1, a2) = plt.subplots(1, 2, figsize=(9.6, 3.6), constrained_layout=True)
        fig.suptitle(
            f"TX {t['transmitter']}, {t['khz']} kHz: {t['antennaName']} at {t['beamDeg']}° (WRMI) "
            f"vs {t['schedule']['designation']} at {t['scheduleBeamDeg']}° (schedule)",
            color=TEXT,
            fontsize=10,
            x=0.01,
            ha="left",
        )
        series = [("WRMI assignment (this version)", o, WRMI, 2.0), ("schedule (published app)", s, SCHEDULE, 2.0)] + [
            (v["label"], v["cuts"], VARIANT[i], 1.2) for i, v in enumerate(variants)
        ]
        for label, c, colour, lw in series:
            a1.plot(el, c["elevationFront"], color=colour, lw=lw, label=f"{label}: {c['maxGainDbi']:.1f} dBi at {c['maxElevationDeg']:.1f}°")
            if lw == 2.0:
                a1.plot(el, c["elevationBack"], color=colour, lw=1.0, ls=(0, (2, 2)))
            a2.plot(az, c["azimuth"][str(take_off)], color=colour, lw=lw, label=label)
        a1.set_xlim(0, 60)
        a1.set_ylim(*ylim)
        a1.set_xlabel("Elevation (°); dotted: towards the back")
        a1.set_ylabel("Gain (dBi)")
        a1.legend(loc="lower right", fontsize=7.5)
        a2.set_xlim(-180, 180)
        a2.set_xticks(range(-180, 181, 60))
        a2.set_ylim(*ylim)
        a2.set_xlabel(f"Azimuth from WRMI's beam (°), at {take_off}° elevation")
        if t["scheduleBeamDeg"] != t["beamDeg"]:
            off = (t["scheduleBeamDeg"] - t["beamDeg"] + 540) % 360 - 180
            a2.axvline(off, color=SCHEDULE, lw=0.8, ls=(0, (1, 2)))
            a2.annotate("schedule's beam", (off, ylim[1] - 1), color=MUTED, fontsize=7.5, ha="left", va="top", xytext=(3, 0), textcoords="offset points")
        f = t.get("figures")
        if f:
            src = f"stated: {f['gainDbi']:.1f} dBi, take-off {f['takeoffDeg']:.1f}°" + (" (extrapolated)" if f.get("extrapolated") else "")
            a1.annotate(src, (0.01, 0.98), xycoords="axes fraction", fontsize=7.5, color=MUTED, va="top")
        fig.savefig(FIG / f"pattern-tx{t['transmitter']}.png", dpi=150)
        plt.close(fig)
        print(f"figures/pattern-tx{t['transmitter']}.png")


if __name__ == "__main__":
    main()
