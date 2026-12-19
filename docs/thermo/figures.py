"""Figures for thermo.tex from the page's own code: node figdata.js > /tmp/tfd.json && python3 figures.py /tmp/tfd.json"""
import json, sys
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
plt.rcParams.update({'font.size': 9, 'axes.grid': True, 'grid.alpha': 0.3, 'figure.dpi': 150, 'savefig.bbox': 'tight', 'lines.linewidth': 1.6})
D = json.load(open(sys.argv[1]))
COL = {'Ar': '#2a78d6', 'Xe': '#eb6834', 'N2': '#1baf7a'}
NAME = {'Ar': 'Argon', 'Xe': 'Xenon', 'N2': 'Nitrogen'}
def nn(a): return np.array([np.nan if v is None else v for v in a], float)

# 1. P-T diagrams
fig, ax = plt.subplots(figsize=(6.2, 3.8))
for s, c in D['pt'].items():
    ax.plot(c['sat']['T'], np.array(c['sat']['p']) / 1e5, color=COL[s], label=NAME[s])
    ax.plot(c['melt']['T'], np.array(c['melt']['p']) / 1e5, color=COL[s], ls='--')
    ax.plot(c['sub']['T'], np.array(c['sub']['p']) / 1e5, color=COL[s], ls=':')
    ax.plot([c['Tt']], [c['pt'] / 1e5], 'o', color=COL[s], ms=4); ax.plot([c['Tc']], [c['pc'] / 1e5], 's', color=COL[s], ms=4)
ax.set_yscale('log'); ax.set_ylim(1e-3, 1e3); ax.set_xlim(30, 320)
ax.set_xlabel('Temperature (K)'); ax.set_ylabel('Pressure (bar)'); ax.legend(loc='lower right')
ax.text(0.02, 0.95, 'solid: boiling   dashed: melting   dotted: sublimation\ncircles: triple points   squares: critical points', transform=ax.transAxes, va='top', fontsize=7.5)
fig.savefig('fig/t_pt.pdf'); plt.close(fig)

# 2. saturated liquid density, compressibility and Rayleigh length
fig, axs = plt.subplots(1, 3, figsize=(7.2, 2.6))
for s, r in D['sat'].items():
    T = np.array(r['T'])
    axs[0].plot(T, r['rhoL'], color=COL[s], label=NAME[s]); axs[0].plot(T, r['rhoV'], color=COL[s], ls=':')
    axs[1].plot(T, r['kT'], color=COL[s]); axs[2].plot(T, r['L128'], color=COL[s])
axs[0].set_ylabel('density (g/cm$^3$)'); axs[1].set_ylabel(r'$\kappa_T$ (GPa$^{-1}$)'); axs[1].set_yscale('log')
axs[2].set_ylabel('Rayleigh length (cm)'); axs[2].set_yscale('log')
for a in axs: a.set_xlabel('T (K)')
axs[0].legend(fontsize=7)
axs[2].text(0.03, 0.04, 'Ar 128 nm, Xe 175 nm, N$_2$ 400 nm', transform=axs[2].transAxes, fontsize=6.5)
fig.tight_layout(); fig.savefig('fig/t_sat.pdf'); plt.close(fig)

# 3. Ar-N2 T-x
t = D['tx']; x = np.array(t['x'])
fig, ax = plt.subplots(figsize=(5.2, 3.4))
ax.plot(x, nn(t['dew']), color='#e87ba4', label='dew (vapour starts to condense)')
ax.plot(x, nn(t['bub']), color='#eda100', label='bubble (liquid starts to boil)')
ax.plot(x, nn(t['liq']), color='#2a78d6', label='liquidus (liquid starts to freeze)')
ax.plot(x, nn(t['sol']), color='#1baf7a', ls='--', label='solidus (solid starts to melt)')
ax.set_xlabel('mole fraction of N$_2$'); ax.set_ylabel('T (K)'); ax.legend(fontsize=7, loc='upper right'); ax.set_xlim(0, 1)
ax.text(0.45, 76, 'V', fontsize=9); ax.text(0.05, 80, 'L', fontsize=9); ax.text(0.1, 66, 'S', fontsize=9)
fig.savefig('fig/t_tx.pdf'); plt.close(fig)

# 4. LAr dispersion
fig, axs = plt.subplots(1, 2, figsize=(7.0, 2.8))
for m, lab, ls in (('deap', r'$\lambda_{UV}=106.7$ nm (DEAP)', '-'), ('free', r'fitted $\lambda_{UV}$', '--')):
    d = D['disp'][m]
    axs[0].plot(d['lam'], d['n'], ls=ls, color='#2a78d6', label=lab); axs[1].plot(d['lam'], d['ng'], ls=ls, color='#2a78d6', label=lab)
axs[0].plot(D['ss']['wl'], D['ss']['n90'], 'o', ms=3, color='k', label='Sinnock & Smith, 90 K')
axs[0].errorbar([127], [1.364], yerr=[0.005], fmt='s', ms=3, color='#eb6834', label='from $v_g$ (127 nm)')
axs[1].axhline(29.9792458 / 13.40, color='#eb6834', lw=1, ls=':'); axs[1].text(400, 29.9792458 / 13.40 + 0.05, r'$c/v_g$ measured at 127 nm', fontsize=7, color='#eb6834')
axs[0].set_xlabel('wavelength (nm)'); axs[0].set_ylabel('refractive index $n$'); axs[0].legend(fontsize=6.5)
axs[1].set_xlabel('wavelength (nm)'); axs[1].set_ylabel(r'group index $n-\lambda\,dn/d\lambda$'); axs[1].set_ylim(1.2, 3.2)
fig.tight_layout(); fig.savefig('fig/t_disp.pdf'); plt.close(fig)

# 5. Rayleigh length vs wavelength
fig, ax = plt.subplots(figsize=(5.2, 3.3))
for m, ls in (('deap', '-'), ('free', '--')):
    d = D['disp'][m]; ax.plot(d['lam'], nn(d['L']) / 100, ls=ls, color=COL['Ar'], label='LAr 89 K' + (' (fitted pole)' if m == 'free' else ''))
ax.plot(D['ray']['Xe']['lam'], nn(D['ray']['Xe']['L']) / 100, color=COL['Xe'], label='LXe 170 K')
ax.plot(D['ray']['N2']['lam'], nn(D['ray']['N2']['L']) / 100, color=COL['N2'], label='LN$_2$ 77 K')
ax.set_yscale('log'); ax.set_xlabel('wavelength (nm)'); ax.set_ylabel('Rayleigh scattering length (m)'); ax.legend(fontsize=7)
fig.savefig('fig/t_ray.pdf'); plt.close(fig)

# 6. concentration fluctuations
fig, ax = plt.subplots(figsize=(5.2, 3.2))
for s, c in D['conc'].items():
    ax.plot(c['x'], np.array(c['Lc']) / 100, color=COL[s], label='concentration term, ' + NAME[s].lower())
    ax.plot(c['x'], np.array(c['L']) / 100, color=COL[s], ls='--', label='total, ' + NAME[s].lower())
ax.plot(D['conc']['N2']['x'], np.array(D['conc']['N2']['Ld']) / 100, color='k', ls=':', label='density term (pure LAr)')
ax.set_xscale('log'); ax.set_yscale('log'); ax.set_xlabel('mole fraction of dopant in LAr (87 K)'); ax.set_ylabel('scattering length at 400 nm (m)'); ax.legend(fontsize=6.5)
fig.savefig('fig/t_conc.pdf'); plt.close(fig)
print('figures written')
