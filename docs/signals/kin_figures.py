"""Figures for kinematics.tex from kinfig.js output:  node kinfig.js > /tmp/kfd.json && python3 kin_figures.py /tmp/kfd.json"""
import json, os, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
D = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/kfd.json"))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fig"); os.makedirs(OUT, exist_ok=True)
C = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100"]
MUTED = "#52514e"
plt.rcParams.update({"font.family": "serif", "font.size": 9, "axes.edgecolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
                     "axes.grid": True, "grid.color": "#e4e3df", "grid.linewidth": 0.6, "axes.spines.top": False, "axes.spines.right": False,
                     "legend.frameon": False, "lines.linewidth": 1.4, "savefig.bbox": "tight"})
def save(f, n): f.savefig(os.path.join(OUT, n + ".pdf")); plt.close(f)

f, axs = plt.subplots(1, 2, figsize=(6.8, 2.6))
k = D["a13"]
axs[0].plot(k["th3"], k["T3"], color=C[0], label="neutron")
axs[0].plot(k["th4"], k["T4"], color=C[1], label=r"$^{16}$O")
axs[0].plot(k["nth3"], k["nT3"], color=C[0], ls="--", lw=1, label="classical")
axs[0].set_xlim(0, 180); axs[0].set_ylim(0); axs[0].set_xlabel(r"lab angle $\theta$ (deg)"); axs[0].set_ylabel("lab kinetic energy (MeV)")
axs[0].set_title(r"$^{13}$C$(\alpha,n)^{16}$O, $T_\alpha=5.3$ MeV", fontsize=9); axs[0].legend(fontsize=7)
k = D["inv"]
axs[1].plot(k["th3"], k["T3"], color=C[0], label="proton")
axs[1].plot(k["th4"], k["T4"], color=C[1], label=r"$^{12}$C")
axs[1].set_xlim(0, 95); axs[1].set_ylim(0); axs[1].set_xlabel(r"lab angle $\theta$ (deg)")
axs[1].set_title(r"$^{12}$C on p (inverse), 120 MeV", fontsize=9); axs[1].legend(fontsize=7)
save(f, "k_curves")

f, ax = plt.subplots(figsize=(3.3, 2.4))
for key, lab, c in [("d_iso", "isotropic", C[0]), ("d_fwd", r"$a_1=0.6$", C[1]), ("d_spread", "isotropic, 300 keV FWHM beam", C[2])]:
    ax.plot(D[key]["x"], D[key]["y"], color=c, label=lab)
ax.set_xlabel(r"lab neutron energy (MeV)"); ax.set_ylabel(r"$dN/dT$ (1/MeV)"); ax.set_ylim(0, 0.75); ax.legend(fontsize=7, loc="upper left")
save(f, "k_box")

f, ax = plt.subplots(figsize=(3.3, 2.4))
r = np.array(D["rel"]); ax.semilogx(r[:, 0], 100 * np.abs(r[:, 1]), color=C[0])
ax.set_yscale("log"); ax.set_xlabel(r"$T_\alpha$ (MeV)"); ax.set_ylabel(r"|classical/exact $-1$| (%)")
ax.set_title(r"neutron energy at $\theta=90^\circ$, $^{13}$C$(\alpha,n)$", fontsize=9)
save(f, "k_rel")
print("ok")
