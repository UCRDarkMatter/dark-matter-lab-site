#!/usr/bin/env python3
"""Build data/thermo/fluids.json for the Noble Liquid Properties page (Thermo.html).

Collects, for argon, xenon and nitrogen:
  * the reference Helmholtz equations of state (Tegeler 1999, Lemmon & Span 2006, Span 2000) as coded in CoolProp's
    fluid files (dev/fluids/*.json in https://github.com/CoolProp/CoolProp);
  * the GERG-type reducing parameters for Ar-N2 (EOS-CG, Gernert & Span 2016, from CoolProp's mixture_binary_pairs.json);
  * viscosity and thermal conductivity tabulated on a (T, rho) grid with the CoolProp library;
  * melting and sublimation lines, surface tension;
  * the SLV equation of state of Yokozeki as parameterised by Campestrini et al., Fluid Phase Equilib. 379 (2014) 139;
  * optical constants (gas-phase dispersion, static polarisability, LAr liquid refractivity fit).

Usage: python3 tools/thermo/build_fluids.py /path/to/CoolProp/dev  data/thermo/fluids.json
Needs: pip install CoolProp numpy
"""
import json, sys, math
import numpy as np
import CoolProp
import CoolProp.CoolProp as CP

DEV, OUT = sys.argv[1], sys.argv[2]
NAMES = {'Ar': 'Argon', 'Xe': 'Xenon', 'N2': 'Nitrogen'}

# Campestrini et al. 2014, Tables 1 and 3 (units: K, MPa, L/mol; a in L^2 MPa / mol^2).  Xe Zc printed as 3.7507 is a typo.
SLV = {
 'Ar': dict(Zc=0.37507, b0=0.331, b1=-0.148, b2=2.870, m=1.046, d=3.202e-2, c=3.299e-2, a0=1.000e-2, a1=19.677, a2=3.867, n=0.379, Tc=150.687, Pc=4.863),
 'N2': dict(Zc=0.37503, b0=0.332, b1=-0.180, b2=3.482, m=0.943, d=3.850e-2, c=3.925e-2, a0=1.000e-2, a1=27.663, a2=4.207, n=0.364, Tc=126.192, Pc=3.3958),
 # Xe: the printed a0, a1 give a(Tc) = 0.4082, not the printed ac = 0.4189 (Ar, N2 are consistent); scale a0, a1 by 0.4189/0.41093
 # so that a(Tc) = ac.  This also brings the SLV normal boiling point from 162.8 K to 164.9 K (reference 165.05 K).
 'Xe': dict(Zc=0.37507, b0=0.326, b1=-0.115, b2=3.077, m=1.354, d=5.134e-2, c=5.283e-2, a0=0.971e-2 * 1.019392, a1=16.382 * 1.019392, a2=3.710, n=0.399, Tc=289.733, Pc=5.842),
}
# Table 7 of Campestrini et al. (values x 1e-2): k_ij, m_ij, n_ij, l_ij.  N2-Xe is not given: zero (flagged on the page).
SLV_BIN = {'Ar|N2': [-0.8931e-2, -2.7312e-2, 3.2438e-2, 1.4479e-2],
           'Ar|Xe': [-1.1016e-2, -7.5756e-2, 13.7155e-2, 8.6111e-2],
           'N2|Xe': [0, 0, 0, 0]}

# Gas-phase dispersion at 0 C, 101325 Pa (lambda in um):  n - 1 = sum_k B_k / (C_k - lambda^-2)  (+ const)
#   Ar: Bideau-Mehu et al., JQSRT 25 (1981) 395;  Xe: as in the lab's fluorescence_sim.C;  N2: Peck & Khanna, JOSA 56 (1966) 1059
DISP = {
 'Ar': dict(c0=0.0, B=[2.50141e-3, 5.00283e-4, 5.22343e-2], C=[91.012, 87.892, 214.02], rho0=44.6164, src='Bideau-Mehu et al. 1981 (140-568 nm)'),
 'Xe': dict(c0=0.0, B=[1.2055e-2 * 0.26783, 1.2055e-2 * 0.29481, 1.2055e-2 * 5.03330], C=[43.741, 57.480, 112.74], rho0=None, src='Bideau-Mehu et al. 1981 form, as in fluorescence_sim.C'),
 'N2': dict(c0=6.8552e-5, B=[3.243157e-2], C=[144.0], rho0=None, src='Peck & Khanna 1966 (468-2060 nm)'),
}
ALPHA_STATIC = {'Ar': 1.6411, 'Xe': 4.044, 'N2': 1.7403}   # static polarisability, angstrom^3 (CRC Handbook)
KING = {'Ar': 1.0, 'Xe': 1.0, 'N2': 1.034}                  # King correction factor (depolarisation) for Rayleigh scattering

# Sinnock & Smith, Phys. Rev. 181 (1969) 1297: LAr refractive index along the saturation line
SS_WL = [643.9, 578.0, 546.1, 508.6, 475.3, 435.8, 406.3, 365.0, 361.2]
SS = {83.81: [1.2321, 1.2328, 1.2334, 1.2341, 1.2349, 1.2361, 1.2372, 1.2392, 1.2395],
      86.0: [1.2295, 1.2303, 1.2308, 1.2316, 1.2324, 1.2336, 1.2347, 1.2367, 1.2370],
      88.0: [1.2274, 1.2282, 1.2287, 1.2295, 1.2303, 1.2315, 1.2326, 1.2346, 1.2349],
      90.0: [1.2256, 1.2264, 1.2269, 1.2277, 1.2285, 1.2297, 1.2308, 1.2331, 1.2326]}

def gas_ll_per_mol(sp, lam_um):
    """Molar refractivity A (m^3/mol) from the gas dispersion: (n^2-1)/(n^2+2) = A rho."""
    d = DISP[sp]
    s = lam_um ** -2
    nm1 = d['c0'] + sum(B / (C - s) for B, C in zip(d['B'], d['C']))
    n = 1 + nm1
    rho = CP.PropsSI('Dmolar', 'T', 273.15, 'P', 101325, NAMES[sp])
    return (n * n - 1) / (n * n + 2) / rho

def build():
    out = {'_about': 'Built by tools/thermo/build_fluids.py. EoS coefficients from CoolProp fluid files; see the explainer docs/thermo/thermo.pdf.',
           'fluids': {}, 'slv_binary': SLV_BIN, 'gerg_binary': {}}
    for sp, name in NAMES.items():
        js = json.load(open(f'{DEV}/fluids/{name}.json'))
        e = js['EOS'][0]
        st = e['STATES']
        f = {'name': name, 'M': e['molar_mass'], 'R': e['gas_constant'],
             'Tc': st['reducing']['T'], 'rhoc': st['reducing']['rhomolar'], 'pc': st['reducing']['p'],
             'Tt': e['Ttriple'], 'pt': e.get('ptriple', None) or st['sat_min_liquid']['p'],
             'rhoLt': st['sat_min_liquid']['rhomolar'], 'rhoVt': st['sat_min_vapor']['rhomolar'],
             'Tmax': e['T_max'], 'pmax': e['p_max'], 'eos_ref': e['BibTeX_EOS']}
        ar = []
        for t in e['alphar']:
            if t['type'] == 'ResidualHelmholtzPower':
                ar.append({'type': 'power', 'n': t['n'], 'd': t['d'], 't': t['t'], 'l': t['l']})
            elif t['type'] == 'ResidualHelmholtzGaussian':
                ar.append({'type': 'gauss', 'n': t['n'], 'd': t['d'], 't': t['t'], 'eta': t['eta'], 'eps': t['epsilon'], 'beta': t['beta'], 'gamma': t['gamma']})
            else:
                raise SystemExit('unhandled alphar ' + t['type'])
        a0 = []
        for t in e['alpha0']:
            ty = t['type']
            if ty in ('IdealGasHelmholtzLead', 'IdealGasHelmholtzEnthalpyEntropyOffset'):
                a0.append({'type': 'lead', 'a1': t['a1'], 'a2': t['a2']})
            elif ty == 'IdealGasHelmholtzLogTau':
                a0.append({'type': 'logtau', 'a': t['a']})
            elif ty == 'IdealGasHelmholtzPower':
                a0.append({'type': 'power', 'n': t['n'], 't': t['t']})
            elif ty == 'IdealGasHelmholtzPlanckEinsteinFunctionT':
                a0.append({'type': 'pe', 'n': t['n'], 'theta': [v / t['Tcrit'] for v in t['v']]})
            else:
                raise SystemExit('unhandled alpha0 ' + ty)
        f['alphar'], f['alpha0'] = ar, a0
        anc = js['ANCILLARIES']
        for k in ('pS', 'rhoL', 'rhoV'):
            a = anc[k]
            f['anc_' + k] = {'type': a['type'], 'n': a['n'], 't': a['t'], 'Tr': a['T_r'], 'red': a['reducing_value'], 'tau': bool(a.get('using_tau_r', False))}
        st_ = anc['surface_tension']; f['sigma'] = {'a': st_['a'], 'n': st_['n'], 'Tc': st_['Tc']}
        if sp == 'Xe':   # Simon equation, fcc branch: Ferreira & Lobo, J. Chem. Thermodyn. 40 (2008) 618
            f['melt'] = {'T0': 161.404, 'p0': 81675.0, 'a': [259.351e6 / 81675.0], 't': [1.4905], 'src': 'Simon equation, Ferreira & Lobo, J. Chem. Thermodyn. 40 (2008) 618'}
        if 'melting_line' in anc:
            p = anc['melting_line']['parts'][0]
            f['melt'] = {'T0': p['T_0'], 'p0': p['p_0'], 'a': p['a'], 't': p['t'], 'src': anc['melting_line']['BibTeX']}
        f['slv'] = SLV[sp]
        f['disp'] = {k: v for k, v in DISP[sp].items() if k != 'rho0'}
        f['alpha_static'] = ALPHA_STATIC[sp]
        f['king'] = KING[sp]
        # transport tables on (T, rho) grid, rho from 0 to 1.15 x saturated liquid density at the triple point
        Tg = np.linspace(f['Tt'], min(f['Tmax'], 3 * f['Tc']), 70)
        Dg = np.linspace(0, 1.12 * f['rhoLt'], 120)
        AS = CoolProp.AbstractState('HEOS', name)
        eta = np.full((len(Tg), len(Dg)), np.nan); lam = np.full_like(eta, np.nan)
        for i, T in enumerate(Tg):
            for j, D in enumerate(Dg):
                Dd = max(D, 1e-3)
                try:
                    # inside the dome the correlations are still smooth functions of (T, rho) (metastable extension);
                    # keep them so that interpolation near the saturated liquid is not contaminated
                    AS.specify_phase(CoolProp.iphase_liquid if Dd > f['rhoc'] else CoolProp.iphase_gas)
                    AS.update(CoolProp.DmolarT_INPUTS, Dd, T)
                    eta[i, j] = AS.viscosity(); lam[i, j] = AS.conductivity()
                except Exception:
                    pass
        # store dilute-gas values separately and tabulate the residual eta - eta0(T): the residual vanishes at low density,
        # so bilinear interpolation stays accurate for saturated vapour too
        eta0 = np.array([CP.PropsSI('V', 'T', T, 'Dmolar', 1e-3, name) for T in Tg]); lam0 = np.array([CP.PropsSI('L', 'T', T, 'Dmolar', 1e-3, name) for T in Tg])
        eta -= eta0[:, None]; lam -= lam0[:, None]
        # fill the dome by linear interpolation in density at each T (smooth, never used for stable states)
        for arr in (eta, lam):
            for i in range(len(Tg)):
                row = arr[i]; ok = np.isfinite(row)
                if ok.sum() >= 2: arr[i] = np.interp(Dg, Dg[ok], row[ok])
            for j in range(len(Dg)):
                col = arr[:, j]; ok = np.isfinite(col)
                if ok.sum() >= 2: arr[:, j] = np.interp(Tg, Tg[ok], col[ok])
                else: arr[:, j] = np.nan_to_num(col, nan=0)
        f['transport'] = {'T': [round(x, 4) for x in Tg], 'rho': [round(x, 3) for x in Dg],
                          'eta0': [float('%.6g' % v) for v in eta0], 'lam0': [float('%.6g' % v) for v in lam0], 'eta': [[float('%.4g' % v) for v in r] for r in eta], 'lambda': [[float('%.4g' % v) for v in r] for r in lam],
                          'src': 'CoolProp ' + str(js['TRANSPORT'].get('viscosity', [{}])[0].get('BibTeX', '') if isinstance(js['TRANSPORT'].get('viscosity'), list) else js['TRANSPORT'].get('viscosity', {}).get('BibTeX', ''))}
        out['fluids'][sp] = f
    # Ar-N2 reducing parameters (CoolProp: Name1 = Nitrogen, Name2 = Argon)
    for p in json.load(open(f'{DEV}/mixtures/mixture_binary_pairs.json')):
        if {p['Name1'], p['Name2']} == {'Nitrogen', 'Argon'}:
            inv = {v: k for k, v in NAMES.items()}
            out['gerg_binary'][inv[p['Name1']] + '|' + inv[p['Name2']]] = {k: p[k] for k in ('betaT', 'gammaT', 'betaV', 'gammaV')}
    # LAr: as in Westerdale et al. (DEAP-3600 optical model, arXiv:2312.07712), a Sellmeier form
    #   n^2(lambda) = a0 + aUV l^2/(l^2 - lUV^2) + aIR l^2/(l^2 - lIR^2),  lUV = 106.7 nm, lIR = 960 nm,
    # at a reference density, with a temperature-independent molar refractivity A(lambda) (Lorentz-Lorenz), fitted to
    # Sinnock & Smith 1969 (83.8-90 K) and n(127 nm) = 1.364 +- 0.005 at 89 K (from v_g of Babicz et al. 2020).
    from scipy.optimize import least_squares
    lUV, lIR = 106.7, 960.0
    rho_ref = CP.PropsSI('Dmolar', 'T', 90.0, 'Q', 0, 'Argon')
    pts = []
    for T, ns in SS.items():
        rho = CP.PropsSI('Dmolar', 'T', T, 'Q', 0, 'Argon')
        pts += [(wl, rho, n, 1e-4) for wl, n in zip(SS_WL, ns)]
    pts.append((127.0, CP.PropsSI('Dmolar', 'T', 89.0, 'Q', 0, 'Argon'), 1.364, 0.005))
    def npred(p, wl, rho):
        e = p[0] + p[1] * wl ** 2 / (wl ** 2 - lUV ** 2) + p[2] * wl ** 2 / (wl ** 2 - lIR ** 2)
        A = (e - 1) / (e + 2) / rho_ref
        y = A * rho
        return np.sqrt((1 + 2 * y) / (1 - y))
    # Two variants, both passing through n(127 nm) = 1.364 (weighted as sigma = 0.0003):
    #   'deap': lUV fixed at the atomic resonance 106.7 nm, as in arXiv:2312.07712 (visible residuals ~5e-4);
    #   'free': lUV fitted (an effective liquid-phase pole near 87 nm, close to the LAr band gap; visible residuals 2e-4).
    def npred2(p, wl, rho, l_uv):
        e = p[0] + p[1] * wl ** 2 / (wl ** 2 - l_uv ** 2) + p[2] * wl ** 2 / (wl ** 2 - lIR ** 2)
        y = (e - 1) / (e + 2) / rho_ref * rho
        return np.sqrt((1 + 2 * y) / (1 - y))
    variants = {}
    for name, free in (('deap', False), ('free', True)):
        def resid(q):
            l_uv = q[3] if free else lUV
            return [(npred2(q, wl, rho, l_uv) - n) / (sn if wl > 200 else 0.0003) for wl, rho, n, sn in pts]
        q = least_squares(resid, [1.36, 0.15, 0.012, lUV]).x
        l_uv = q[3] if free else lUV
        r = np.array([npred2(q, wl, rho, l_uv) - n for wl, rho, n, sn in pts])
        variants[name] = {'a0': q[0], 'aUV': q[1], 'aIR': q[2], 'lUV': l_uv, 'lIR': lIR, 'rho_ref': rho_ref,
                          'rms_vis': float(np.sqrt(np.mean(r[:-1] ** 2))), 'n127': float(r[-1] + 1.364)}
        print(name, variants[name])
    out['fluids']['Ar']['liq_refr'] = variants['deap']
    out['fluids']['Ar']['liq_refr_variants'] = variants
    json.dump(out, open(OUT, 'w'), separators=(',', ':'))
    print('wrote', OUT)

build()
