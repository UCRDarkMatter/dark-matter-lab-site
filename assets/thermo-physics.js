/* Noble Liquid Properties: physics engine (no DOM).
   - Pure fluids and single-phase mixtures: reference Helmholtz equations of state (Tegeler 1999 for Ar, Lemmon & Span 2006
     for Xe, Span 2000 for N2) combined with GERG-type multi-fluid mixing (Kunz & Wagner); Ar-N2 reducing parameters of
     EOS-CG (Gernert & Span 2016), the other pairs Lorentz-Berthelot (beta = gamma = 1).
   - Phase equilibria involving mixtures and all solid phases: the solid-liquid-vapour equation of state of Yokozeki as
     parameterised by Campestrini et al., Fluid Phase Equilib. 379 (2014) 139, anchored to the reference pure-fluid lines.
   - Optics: Lorentz-Lorenz with gas-phase dispersion (and a liquid-argon refractivity fit), Einstein-Smoluchowski Rayleigh
     scattering with density and concentration fluctuations.
   Units: SI unless stated (T in K, p in Pa, molar density in mol/m^3). */
(function (root) {
  'use strict';
  var C = ['Ar', 'Xe', 'N2'];
  var NAV = 6.02214076e23, KB = 1.380649e-23, RGAS = 8.314462618, CLIGHT = 299792458;
  var F = null, BIN = {}, SLVBIN = {};

  function init(data) {
    F = data.fluids; BIN = {}; SLVBIN = {};
    Object.keys(data.gerg_binary || {}).forEach(function (k) {
      var p = data.gerg_binary[k], ij = k.split('|');
      BIN[ij[0] + '|' + ij[1]] = p;
      BIN[ij[1] + '|' + ij[0]] = { betaT: 1 / p.betaT, gammaT: p.gammaT, betaV: 1 / p.betaV, gammaV: p.gammaV };
    });
    Object.keys(data.slv_binary || {}).forEach(function (k) {
      var v = data.slv_binary[k], ij = k.split('|');
      SLVBIN[ij[0] + '|' + ij[1]] = v; SLVBIN[ij[1] + '|' + ij[0]] = v;
    });
    C.forEach(function (s) {             // gas density at 0 C, 1 atm for the dispersion formulas
      var f = F[s]; f.rho0 = null;
      f.rho0 = densityTP(273.15, 101325, unit(s), 'vap').rho;
    });
  }
  function unit(s) { var x = [0, 0, 0]; x[C.indexOf(s)] = 1; return x; }
  function norm(x) { var t = x[0] + x[1] + x[2]; return [x[0] / t, x[1] / t, x[2] / t]; }

  /* ------------------------------------------------------------ pure-fluid Helmholtz terms */
  // residual part: returns [a, d*a_d, d^2*a_dd, t*a_t, t^2*a_tt, d*t*a_dt]
  function alphar(f, d, t) {
    var r = [0, 0, 0, 0, 0, 0], ld = Math.log(d), lt = Math.log(t);
    for (var k = 0; k < f.alphar.length; k++) {
      var g = f.alphar[k], n = g.n.length, i, v, A, Bt;
      if (g.type === 'power') {
        for (i = 0; i < n; i++) {
          var di = g.d[i], ti = g.t[i], li = g.l[i], dl = li > 0 ? Math.exp(li * ld) : 0;
          v = g.n[i] * Math.exp(di * ld + ti * lt - dl);
          A = di - li * dl;
          r[0] += v; r[1] += v * A; r[2] += v * (A * (A - 1) - li * li * dl);
          r[3] += v * ti; r[4] += v * ti * (ti - 1); r[5] += v * ti * A;
        }
      } else {
        for (i = 0; i < n; i++) {
          var dd = d - g.eps[i], tt = t - g.gamma[i];
          v = g.n[i] * Math.exp(g.d[i] * ld + g.t[i] * lt - g.eta[i] * dd * dd - g.beta[i] * tt * tt);
          A = g.d[i] - 2 * g.eta[i] * d * dd; Bt = g.t[i] - 2 * g.beta[i] * t * tt;
          r[0] += v; r[1] += v * A; r[2] += v * (A * A - g.d[i] - 2 * g.eta[i] * d * d);
          r[3] += v * Bt; r[4] += v * (Bt * Bt - g.t[i] - 2 * g.beta[i] * t * t); r[5] += v * A * Bt;
        }
      }
    }
    return r;
  }
  // ideal part without ln(delta): returns [a, t*a_t, t^2*a_tt]
  function alpha0(f, t) {
    var r = [0, 0, 0];
    f.alpha0.forEach(function (g) {
      if (g.type === 'lead') { r[0] += g.a1 + g.a2 * t; r[1] += g.a2 * t; }
      else if (g.type === 'logtau') { r[0] += g.a * Math.log(t); r[1] += g.a; r[2] -= g.a; }
      else if (g.type === 'power') g.n.forEach(function (n, i) { var v = n * Math.pow(t, g.t[i]); r[0] += v; r[1] += g.t[i] * v; r[2] += g.t[i] * (g.t[i] - 1) * v; });
      else if (g.type === 'pe') g.n.forEach(function (n, i) {
        var x = g.theta[i] * t, e = Math.exp(-x);
        r[0] += n * Math.log(1 - e); r[1] += n * x * e / (1 - e); r[2] -= n * x * x * e / ((1 - e) * (1 - e));
      });
    });
    return r;
  }

  /* ------------------------------------------------------------ multi-fluid mixture */
  function reducing(x) {
    var Tr = 0, vr = 0;
    for (var i = 0; i < 3; i++) {
      if (!x[i]) continue;
      var fi = F[C[i]];
      Tr += x[i] * x[i] * fi.Tc; vr += x[i] * x[i] / fi.rhoc;
      for (var j = i + 1; j < 3; j++) {
        if (!x[j]) continue;
        var fj = F[C[j]], p = BIN[C[i] + '|' + C[j]] || { betaT: 1, gammaT: 1, betaV: 1, gammaV: 1 };
        Tr += 2 * x[i] * x[j] * p.betaT * p.gammaT * (x[i] + x[j]) / (p.betaT * p.betaT * x[i] + x[j]) * Math.sqrt(fi.Tc * fj.Tc);
        vr += 2 * x[i] * x[j] * p.betaV * p.gammaV * (x[i] + x[j]) / (p.betaV * p.betaV * x[i] + x[j]) *
          Math.pow(Math.pow(fi.rhoc, -1 / 3) + Math.pow(fj.rhoc, -1 / 3), 3) / 8;
      }
    }
    return { Tr: Tr, rhor: 1 / vr };
  }
  function mixR(x) { return x[0] * F.Ar.R + x[1] * F.Xe.R + x[2] * F.N2.R; }
  function mixM(x) { return x[0] * F.Ar.M + x[1] * F.Xe.M + x[2] * F.N2.M; }
  // all reduced Helmholtz derivatives of the mixture at (T, rho)
  function helm(T, rho, x) {
    var red = reducing(x), d = rho / red.rhor, t = red.Tr / T, ar = [0, 0, 0, 0, 0, 0], a0 = [Math.log(d), 0, 0];
    for (var i = 0; i < 3; i++) {
      if (!x[i]) continue;
      var f = F[C[i]], r = alphar(f, d, t), ti = f.Tc / T, o = alpha0(f, ti);
      for (var k = 0; k < 6; k++) ar[k] += x[i] * r[k];
      a0[0] += x[i] * (o[0] + Math.log(rho / f.rhoc) - Math.log(d) + Math.log(x[i]));
      a0[1] += x[i] * o[1]; a0[2] += x[i] * o[2];
    }
    return { d: d, t: t, ar: ar, a0: a0, R: mixR(x), red: red };
  }
  function pressure(T, rho, x) { var h = helm(T, rho, x); return rho * h.R * T * (1 + h.ar[1]); }
  function props(T, rho, x) {
    var h = helm(T, rho, x), R = h.R, ar = h.ar, a0 = h.a0, M = mixM(x);
    var Z = 1 + ar[1], dpdrho = R * T * (1 + 2 * ar[1] + ar[2]), dpdT = rho * R * (1 + ar[1] - ar[5]);
    var cv = -R * (a0[2] + ar[4]), cp = cv + R * Math.pow(1 + ar[1] - ar[5], 2) / (1 + 2 * ar[1] + ar[2]);
    var u = R * T * (a0[1] + ar[3]), hh = u + R * T * Z, s = R * (a0[1] + ar[3] - a0[0] - ar[0]);
    var g = R * T * (1 + a0[0] + ar[0] + ar[1]);
    var w2 = R * T / M * (1 + 2 * ar[1] + ar[2] - Math.pow(1 + ar[1] - ar[5], 2) / (a0[2] + ar[4]));
    var kT = 1 / (rho * dpdrho), beta = kT * dpdT;
    return {
      T: T, rho: rho, x: x, p: rho * R * T * Z, Z: Z, M: M, rhom: rho * M, cv: cv, cp: cp, u: u, h: hh, s: s, g: g,
      w: Math.sqrt(Math.max(w2, 0)), kT: kT, beta: beta, dpdrho: dpdrho, dpdT: dpdT,
      jt: (T * beta - 1) / (rho * cp),        // Joule-Thomson coefficient, K/Pa
      stable: dpdrho > 0
    };
  }

  /* density at (T, p): scan ln(rho) for the mechanically stable roots, then polish */
  function densityRoots(T, p, x) {
    var red = reducing(x), lo = Math.log(red.rhor * 1e-9), hi = Math.log(red.rhor * 3.6), N = 260, roots = [];
    var prev = null, prevR = 0;
    for (var k = 0; k <= N; k++) {
      var r = Math.exp(lo + (hi - lo) * k / N), f = pressure(T, r, x) - p;
      if (prev != null && isFinite(f) && isFinite(prev) && (prev < 0) !== (f < 0) && f > prev) {
        var a = prevR, b = r, fa = prev, fb = f;          // rising branch only (dp/drho > 0)
        for (var it = 0; it < 80; it++) {
          var m = Math.sqrt(a * b), fm = pressure(T, m, x) - p;
          if ((fm < 0) === (fa < 0)) { a = m; fa = fm; } else { b = m; fb = fm; }
          if (b / a - 1 < 1e-13) break;
        }
        roots.push(0.5 * (a + b));
      }
      prev = f; prevR = r;
    }
    return roots;
  }
  function densityTP(T, p, x, phase) {
    x = norm(x);
    var roots = densityRoots(T, p, x);
    if (!roots.length) return null;
    var r;
    if (phase === 'vap') r = roots[0];
    else if (phase === 'liq') r = roots[roots.length - 1];
    else {
      r = roots[0]; var gb = props(T, r, x).g;
      roots.forEach(function (q) { var g = props(T, q, x).g; if (g < gb - 1e-9) { gb = g; r = q; } });
    }
    var o = props(T, r, x); o.nroots = roots.length; return o;
  }

  /* ------------------------------------------------------------ pure-fluid saturation (reference EoS) */
  function anc(a, T) {
    var th = 1 - T / a.Tr, s = 0;
    for (var i = 0; i < a.n.length; i++) s += a.n[i] * Math.pow(th, a.t[i]);
    if (a.type === 'rhoLnoexp') return a.red * (1 + s);
    return a.red * Math.exp(a.tau ? a.Tr / T * s : s);
  }
  function satT(sp, T) {
    var f = F[sp], x = unit(sp);
    if (T >= f.Tc) return null;
    var rL = anc(f.anc_rhoL, T), rV = anc(f.anc_rhoV, T);
    function res(rL, rV) {
      var a = props(T, rL, x), b = props(T, rV, x);
      return [(a.p - b.p) / f.pc, (a.g - b.g) / (f.R * T)];
    }
    for (var it = 0; it < 60; it++) {
      var r0 = res(rL, rV), eL = rL * 1e-7, eV = rV * 1e-7, r1 = res(rL + eL, rV), r2 = res(rL, rV + eV);
      var J = [[(r1[0] - r0[0]) / eL, (r2[0] - r0[0]) / eV], [(r1[1] - r0[1]) / eL, (r2[1] - r0[1]) / eV]];
      var det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
      if (!isFinite(det) || det === 0) break;
      var dL = (J[1][1] * r0[0] - J[0][1] * r0[1]) / det, dV = (-J[1][0] * r0[0] + J[0][0] * r0[1]) / det;
      var lam = 1;
      while (lam > 1e-3 && (rL - lam * dL <= rV - lam * dV || rV - lam * dV <= 0)) lam /= 2;
      rL -= lam * dL; rV -= lam * dV;
      if (Math.abs(dL / rL) + Math.abs(dV / rV) < 1e-12) break;
    }
    if (!(rL > rV * (1 + 1e-6))) {                         // very close to Tc: fall back on the ancillaries
      rL = anc(f.anc_rhoL, T); rV = anc(f.anc_rhoV, T);
    }
    var L = props(T, rL, x), V = props(T, rV, x);
    return { T: T, p: 0.5 * (L.p + V.p), L: L, V: V, hvap: V.h - L.h };
  }
  function satP(sp, p) {
    var f = F[sp];
    if (p >= f.pc || p < f.pt * 0.999) return null;
    var a = f.Tt, b = f.Tc;
    for (var i = 0; i < 60; i++) { var m = 0.5 * (a + b); if (anc(f.anc_pS, m) < p) a = m; else b = m; }
    var T = 0.5 * (a + b);
    for (var it = 0; it < 20; it++) {
      var s = satT(sp, T); if (!s) break;
      var slope = s.hvap / (T * (1 / s.V.rho - 1 / s.L.rho));    // Clausius-Clapeyron
      var dT = (p - s.p) / slope; T += dT; T = Math.min(T, f.Tc - 1e-6);
      if (Math.abs(dT) < 1e-9) break;
    }
    return satT(sp, T);
  }
  function surfaceTension(sp, T) {
    var s = F[sp].sigma, v = 0; if (T >= s.Tc) return 0;
    for (var i = 0; i < s.a.length; i++) v += s.a[i] * Math.pow(1 - T / s.Tc, s.n[i]);
    return v;
  }

  /* ------------------------------------------------------------ transport (tabulated from CoolProp) */
  function transport(sp, T, rho) {
    var tr = F[sp].transport, Tg = tr.T, Dg = tr.rho;
    if (T < Tg[0] || T > Tg[Tg.length - 1] || rho > Dg[Dg.length - 1]) return null;
    function idx(g, v) { var i = 0; while (i < g.length - 2 && g[i + 1] < v) i++; return [i, (v - g[i]) / (g[i + 1] - g[i])]; }
    var a = idx(Tg, T), b = idx(Dg, rho), i = a[0], j = b[0], u = a[1], w = b[1];
    function bil(M) { return (1 - u) * (1 - w) * M[i][j] + u * (1 - w) * M[i + 1][j] + (1 - u) * w * M[i][j + 1] + u * w * M[i + 1][j + 1]; }
    function lin(v) { return (1 - u) * v[i] + u * v[i + 1]; }
    return { eta: lin(tr.eta0) + bil(tr.eta), lambda: lin(tr.lam0) + bil(tr.lambda) };
  }
  // mixtures: Wilke rule for the dilute part is overkill here; mole-fraction-weighted at the same reduced density
  // components outside their table (e.g. a little xenon at argon temperatures) are dropped if they are below 1%
  function transportMix(T, rho, x) {
    var e = 0, l = 0, w = 0, red = reducing(x);
    for (var i = 0; i < 3; i++) {
      if (!x[i]) continue;
      var r = transport(C[i], T, rho / red.rhor * F[C[i]].rhoc);
      if (!r) { if (x[i] > 0.01) return null; continue; }
      e += x[i] * r.eta; l += x[i] * r.lambda; w += x[i];
    }
    return w > 0 ? { eta: e / w, lambda: l / w, approx: x.filter(function (v) { return v > 0; }).length > 1 } : null;
  }

  /* ------------------------------------------------------------ melting and sublimation lines (pure) */
  function meltP(sp, T) {                      // reference melting curve, Pa (null if none)
    var m = F[sp].melt; if (!m || T < m.T0) return null;
    var s = 1; for (var i = 0; i < m.a.length; i++) s += m.a[i] * (Math.pow(T / m.T0, m.t[i]) - 1);
    return m.p0 * s;
  }
  var SUB = { Ar: { a: -11.391604, src: 'Tegeler et al. 1999' }, N2: { a: -13.088692, src: 'Span et al. 2000' },
              Xe: { a: null, src: 'Clausius-Clapeyron from the triple point, ΔH_fus = 2.27 kJ/mol' } };
  function subP(sp, T) {
    var f = F[sp], a = SUB[sp].a;
    if (a == null) {                                        // Xe: dH_sub = dH_vap(Tt) + dH_fus
      if (SUB.Xe._a == null) { var s = satT('Xe', f.Tt + 1e-6); SUB.Xe._a = -(s.hvap + 2270) / (f.R * f.Tt); }
      a = SUB.Xe._a;
    }
    return f.pt * Math.exp(f.Tt / T * a * (1 - T / f.Tt));
  }
  function meltT(sp, p) {                      // inverse of the melting curve (reference for Ar, N2; SLV for Xe)
    var f = F[sp];
    if (p < f.pt) return null;
    if (!f.melt) { var r = slvPureC(sp, 'S', 'L', p); return r ? r + slvShift(sp, 'SLE', p) : null; }
    var a = f.Tt, b = f.Tt * 3;
    if (meltP(sp, b) < p) return null;
    for (var i = 0; i < 80; i++) { var m = 0.5 * (a + b); if (meltP(sp, m) < p) a = m; else b = m; }
    return 0.5 * (a + b);
  }
  function subT(sp, p) {
    var f = F[sp]; if (p >= f.pt) return null;
    var a = 5, b = f.Tt;
    for (var i = 0; i < 80; i++) { var m = 0.5 * (a + b); if (subP(sp, m) < p) a = m; else b = m; }
    return 0.5 * (a + b);
  }

  /* ------------------------------------------------------------ SLV equation of state (Yokozeki; Campestrini et al. 2014) */
  var RL = 0.00831446262;                       // L MPa / (mol K)
  var PARC = { Ar: {}, Xe: {}, N2: {} };
  function slvPar(sp, T) {
    var c = PARC[sp]; if (c.T === T) return c.v;
    c.T = T; c.v = slvPar0(sp, T); return c.v;
  }
  function slvPar0(sp, T) {
    var q = F[sp].slv, Tr = T / q.Tc, vc = q.Zc * RL * q.Tc / q.Pc;
    return { a: Math.pow(RL * q.Tc, 2) / q.Pc * (q.a0 + q.a1 * Tr * Math.exp(-q.a2 * Math.pow(Tr, q.n))),
             b: vc * (q.b0 + q.b1 * Math.exp(-q.b2 * Math.pow(Tr, q.m))), c: q.c, d: q.d };
  }
  function slvMix(T, n) {                       // n: mole numbers (any scale) -> molar parameters
    var tot = n[0] + n[1] + n[2], x = [n[0] / tot, n[1] / tot, n[2] / tot], P = [], a = 0, b = 0, c = 0, d = 0;
    for (var i = 0; i < 3; i++) P.push(x[i] > 0 ? slvPar(C[i], T) : null);
    for (i = 0; i < 3; i++) {
      if (!(x[i] > 0)) continue;
      for (var j = 0; j < 3; j++) {
        if (!(x[j] > 0)) continue;
        var k = i === j ? [0, 0, 0, 0] : SLVBIN[C[i] + '|' + C[j]], w = x[i] * x[j];
        a += w * Math.sqrt(P[i].a * P[j].a) * (1 - k[0]);
        b += w * 0.5 * (P[i].b + P[j].b) * (1 - k[1]);
        c += w * 0.5 * (P[i].c + P[j].c) * (1 - k[2]);
        d += w * 0.5 * (P[i].d + P[j].d) * (1 - k[3]);
      }
    }
    return { a: a, b: b, c: c, d: d };
  }
  function slvP(T, v, m) { return RL * T / (v - m.b) * (v - m.d) / (v - m.c) - m.a / (v * v); }
  // all real roots of the quartic P v^4 - [P(b+c)+RT] v^3 + [P bc + a + RT d] v^2 - a(b+c) v + a bc = 0 (Durand-Kerner, polished)
  function slvRoots(T, p, m) {
    var RT = RL * T, co = [p, -(p * (m.b + m.c) + RT), p * m.b * m.c + m.a + RT * m.d, -m.a * (m.b + m.c), m.a * m.b * m.c];
    var a1 = co[1] / co[0], a2 = co[2] / co[0], a3 = co[3] / co[0], a4 = co[4] / co[0];
    var sc = Math.max(Math.abs(a1), Math.sqrt(Math.abs(a2)), Math.cbrt(Math.abs(a3)), Math.sqrt(Math.sqrt(Math.abs(a4))));
    var zr = [], zi = [];
    for (var k = 0; k < 4; k++) { var ang = 0.4 + 2 * Math.PI * k / 4; zr.push(sc * Math.cos(ang)); zi.push(sc * Math.sin(ang)); }
    function ev(r, i) {            // Horner in complex arithmetic
      var pr = 1, pi = 0, c = [a1, a2, a3, a4];
      for (var q = 0; q < 4; q++) { var nr = pr * r - pi * i + c[q], ni = pr * i + pi * r; pr = nr; pi = ni; }
      return [pr, pi];
    }
    for (var it = 0; it < 500; it++) {
      var dmax = 0;
      for (k = 0; k < 4; k++) {
        var num = ev(zr[k], zi[k]), dr = 1, di = 0;
        for (var j = 0; j < 4; j++) if (j !== k) { var xr = zr[k] - zr[j], xi = zi[k] - zi[j], tr = dr * xr - di * xi; di = dr * xi + di * xr; dr = tr; }
        var den = dr * dr + di * di; if (!den) continue;
        var qr = (num[0] * dr + num[1] * di) / den, qi = (num[1] * dr - num[0] * di) / den;
        zr[k] -= qr; zi[k] -= qi; dmax = Math.max(dmax, Math.hypot(qr, qi) / (Math.hypot(zr[k], zi[k]) || 1));
      }
      if (dmax < 1e-14) break;
    }
    var out = [];
    for (k = 0; k < 4; k++) {
      if (Math.abs(zi[k]) > 1e-7 * Math.abs(zr[k])) continue;
      var v = zr[k];
      for (it = 0; it < 6; it++) {          // Newton polish on the pressure equation itself
        var f = slvP(T, v, m) - p, h = v * 1e-7, fp = (slvP(T, v + h, m) - slvP(T, v - h, m)) / (2 * h);
        if (!fp) break; var dv = f / fp; if (!isFinite(dv)) break; v -= dv; if (Math.abs(dv) < 1e-15 * v) break;
      }
      out.push(v);
    }
    return out.sort(function (a, b) { return a - b; });
  }
  // molar volume root (L/mol) for phase 'S' (b<v<d), 'L' (smallest v>c) or 'V' (largest v>c); p in MPa.
  // P -> +inf at v -> b+ and v -> c+, so each root is bracketed by marching and then bisected.
  function bis(T, p, m, a, b) {           // f(a) > 0 > f(b) (or the reverse), returns the crossing
    var fa = slvP(T, a, m) - p;
    for (var it = 0; it < 100; it++) {
      var c = 0.5 * (a + b), fc = slvP(T, c, m) - p;
      if ((fc > 0) === (fa > 0)) { a = c; fa = fc; } else b = c;
      if (Math.abs(b - a) < 1e-14 * b) break;
    }
    return 0.5 * (a + b);
  }
  // Roots are descending crossings of P(v) = p (dP/dv < 0). The solid branch is b < v < min(c, d), the fluid branch
  // v > max(c, d) (with mixing rules d can exceed c; then the fluid branch has no hard wall and starts below p).
  function slvVol(T, p, m, phase) {
    var k, v, prev, fprev, lo = Math.min(m.c, m.d), hi = Math.max(m.c, m.d);
    if (phase === 'S') {
      if (!(lo > m.b)) return null;
      var w = lo - m.b; prev = m.b + w * 1e-10; fprev = slvP(T, prev, m) - p;
      for (k = 1; k <= 70; k++) {
        v = m.b + w * Math.pow(1e-10, 1 - k / 70) * (k === 70 ? 1 - 1e-12 : 1);
        var f = slvP(T, v, m) - p;
        if (fprev > 0 && f <= 0) return bis(T, p, m, prev, v);
        prev = v; fprev = f;
      }
      return null;
    }
    var vmax = Math.max(60 * hi, 4 * RL * T / Math.max(p, 1e-12)), N = 170, roots = [];
    prev = hi * (1 + 1e-10); fprev = slvP(T, prev, m) - p;
    for (k = 1; k <= N; k++) {
      v = hi + (vmax - hi) * Math.pow(1e-10, 1 - k / N);
      var g = slvP(T, v, m) - p;
      if (fprev > 0 && g <= 0) roots.push(bis(T, p, m, prev, v));
      prev = v; fprev = g;
    }
    if (!roots.length) return null;
    return phase === 'L' ? roots[0] : roots[roots.length - 1];
  }
  // residual Helmholtz energy / RT for the total mole numbers n at total volume V (analytic continuation with |.| for the solid)
  function slvAr(T, V, n) {
    var tot = n[0] + n[1] + n[2], m = slvMix(T, n), v = V / tot;
    var A = (m.b - m.d) / (m.b - m.c), B = (m.c - m.d) / (m.c - m.b);
    return -tot * (A * Math.log(Math.abs((v - m.b) / v)) + B * Math.log(Math.abs((v - m.c) / v))) - tot * m.a / (RL * T * v);
  }
  // ln fugacity coefficients for composition x in phase ph at (T, p MPa); returns {lnphi, v, ok}
  function slvLnPhi(T, p, x, ph) {
    var m = slvMix(T, x), v = slvVol(T, p, m, ph);
    if (v == null) return null;
    var Z = p * v / (RL * T), V = v, out = [0, 0, 0];
    for (var i = 0; i < 3; i++) {
      if (!(x[i] > 0)) { out[i] = NaN; continue; }
      var h = 1e-6, np = x.slice(), nm = x.slice();
      np[i] += h; nm[i] = Math.max(nm[i] - h, 0);
      out[i] = (slvAr(T, V, np) - slvAr(T, V, nm)) / (np[i] - nm[i]) - Math.log(Z);
    }
    return { lnphi: out, v: v, Z: Z };
  }
  // pure-component two-phase temperature at p (Pa) for phases A,B in 'S','L','V'
  function slvPure(sp, A, B, pPa) {
    var x = unit(sp), p = pPa * 1e-6, f = F[sp];
    function fn(T) { var a = slvLnPhi(T, p, x, A), b = slvLnPhi(T, p, x, B); if (!a || !b) return NaN; var i = C.indexOf(sp); if (Math.abs(a.v - b.v) < 1e-9 * a.v) return NaN; return a.lnphi[i] - b.lnphi[i]; }
    var lo = 0.25 * f.Tt, hi = A === 'S' || B === 'S' ? 6 * f.Tt : 0.9999 * f.slv.Tc, N = 120, prev = null, pT = 0;
    for (var k = 0; k <= N; k++) {
      var T = lo + (hi - lo) * k / N, g = fn(T);
      if (isFinite(g) && prev != null && isFinite(prev) && (g > 0) !== (prev > 0)) {
        var a = pT, b = T, ga = prev;
        for (var it = 0; it < 60; it++) { var mm = 0.5 * (a + b), gm = fn(mm); if (!isFinite(gm)) break; if ((gm > 0) === (ga > 0)) { a = mm; ga = gm; } else b = mm; if (b - a < 1e-9) break; }
        return 0.5 * (a + b);
      }
      prev = g; pT = T;
    }
    return null;
  }
  // reference minus SLV pure transition temperature at p, used to anchor the mixture curves
  var SHIFT = {};
  function slvShift(sp, type, pPa) {
    var key = sp + type + Math.round(Math.log(pPa) * 200);
    if (SHIFT[key] != null) return SHIFT[key];
    var ref = null, slv = null, f = F[sp];
    if (type === 'VLE') { var s = satP(sp, pPa); ref = s ? s.T : null; slv = ref != null ? slvPureC(sp, 'L', 'V', pPa) : null; }
    else if (type === 'SLE') { ref = f.melt ? meltT(sp, pPa) : null; slv = ref != null ? slvPureC(sp, 'S', 'L', pPa) : null; }
    else if (type === 'SVE') { ref = subT(sp, pPa); slv = ref != null ? slvPureC(sp, 'S', 'V', pPa) : null; }
    var v = ref != null && slv != null ? ref - slv : 0;
    SHIFT[key] = v; return v;
  }
  function phasesType(A, B) { var s = [A, B].sort().join(''); return s === 'LV' ? 'VLE' : s === 'LS' ? 'SLE' : 'SVE'; }
  function shiftMix(x, A, B, pPa) { var t = phasesType(A, B), s = 0; for (var i = 0; i < 3; i++) if (x[i] > 0) s += x[i] * slvShift(C[i], t, pPa); return s; }

  /* incipient-phase temperature: phase A of composition x is in equilibrium with a trace of phase B.
     Several starting compositions for B are tried (so that, e.g., a xenon-rich solid is found when it freezes out first);
     of all solutions the physically first one is kept: the highest T for cooling transitions (L->S, V->L, V->S) and the
     lowest T for heating transitions (L->V, S->L, S->V).  Returns {T (anchored), Tslv, y (composition of B)} or null. */
  // is phase ph the most stable homogeneous phase (lowest Gibbs energy) for composition y at (T, p MPa)?
  function stableAs(T, p, y, ph) {
    var g = {}, best = null;
    ['S', 'L', 'V'].forEach(function (q) {
      var r = slvLnPhi(T, p, y, q); if (!r) return;
      var s = 0; for (var i = 0; i < 3; i++) if (y[i] > 0) s += y[i] * r.lnphi[i];
      g[q] = { s: s, v: r.v };
    });
    if (!g[ph]) return false;
    // L and V can be the same root (one fluid phase): then they are equally stable
    Object.keys(g).forEach(function (q) { if (best == null || g[q].s < g[best].s - 1e-9) best = q; });
    return best === ph || Math.abs(g[best].s - g[ph].s) < 1e-7 * Math.max(1, Math.abs(g[ph].s)) || (ph !== 'S' && best !== 'S' && Math.abs(g[best].v - g[ph].v) < 1e-9 * g[ph].v);
  }
  var PURECACHE = {};
  function slvPureC(sp, A, B, pPa) {
    var k = sp + A + B + pPa.toPrecision(8);
    if (!(k in PURECACHE)) PURECACHE[k] = slvPure(sp, A, B, pPa);
    return PURECACHE[k];
  }
  function incipient(x, A, B, pPa) {
    x = norm(x);
    var p = pPa * 1e-6, comps = [0, 1, 2].filter(function (i) { return x[i] > 0; });
    var cooling = (A === 'L' && B === 'S') || (A === 'V' && B !== 'V');
    var known = comps.map(function (i) { return slvPureC(C[i], A, B, pPa); }).filter(function (t) { return t != null; });
    if (known.length < comps.length) {      // e.g. frost points above the triple-point pressures: bracket with the other pure lines
      comps.forEach(function (i) { [['L', 'V'], ['S', 'L'], ['S', 'V']].forEach(function (q) { var t = slvPureC(C[i], q[0], q[1], pPa); if (t != null) known.push(t); }); });
    }
    if (!known.length) return null;
    var lo = Math.min.apply(null, known) * 0.6, hi = Math.max.apply(null, known) * 1.1;
    if (A === 'L' || B === 'L') { var tc = 0; comps.forEach(function (i) { tc = Math.max(tc, F[C[i]].slv.Tc); }); hi = Math.min(hi, tc * 1.05); }
    function g(T, y0) {                               // ln(sum K x) after converging the trial composition
      var a = slvLnPhi(T, p, x, A); if (!a) return null;
      var yy = y0.slice(), s = 1;
      for (var it = 0; it < 40; it++) {
        var b = slvLnPhi(T, p, yy, B); if (!b) return null;
        var nn = [0, 0, 0]; s = 0;
        comps.forEach(function (i) { nn[i] = x[i] * Math.exp(a.lnphi[i] - b.lnphi[i]); s += nn[i]; });
        var dd = 0; comps.forEach(function (i) { nn[i] /= s; dd += Math.abs(nn[i] - yy[i]); });
        yy = nn; if (dd < 1e-9) break;
      }
      return { f: Math.log(s), y: yy };
    }
    var starts = [x.slice()];
    if (comps.length > 1) comps.forEach(function (i) { var y = x.map(function (v, k) { return k === i ? 0.97 + 0.03 * v : 0.03 * v; }); starts.push(norm(y)); });
    var sols = [], N = 22;
    starts.forEach(function (y0) {
      var prev = null, y = y0;
      for (var k = 0; k <= N; k++) {
        var T = lo + (hi - lo) * k / N, r = g(T, y);
        if (!r || !isFinite(r.f)) { prev = null; continue; }
        if (prev && (r.f > 0) !== (prev.f > 0)) {
          var a = prev.T, b = T, fa = prev.f, fb = r.f, ya = prev.y, ok = true, side = 0, Tm = 0.5 * (a + b), rm = null;
          for (var it = 0; it < 60; it++) {            // Illinois regula falsi
            Tm = (a * fb - b * fa) / (fb - fa);
            if (!(Tm > a && Tm < b)) Tm = 0.5 * (a + b);
            rm = g(Tm, ya);
            if (!rm || !isFinite(rm.f)) { ok = false; break; }
            if ((rm.f > 0) === (fa > 0)) { a = Tm; fa = rm.f; ya = rm.y; if (side === -1) fb /= 2; side = -1; }
            else { b = Tm; fb = rm.f; if (side === 1) fa /= 2; side = 1; }
            if (b - a < 2e-6 || Math.abs(rm.f) < 1e-12) break;
          }
          var rr = ok && rm;
          if (rr) {
            var dev = 0; comps.forEach(function (i) { dev = Math.max(dev, Math.abs(Math.log(rr.y[i] / x[i]))); });
            if ((comps.length === 1 || dev > 1e-5) && stableAs(Tm, p, x, A) && stableAs(Tm, p, rr.y, B)) sols.push({ Tslv: Tm, y: rr.y });
          }
        }
        prev = { T: T, f: r.f, y: r.y }; y = r.y;
      }
    });
    if (!sols.length) return null;
    var best = sols[0];
    sols.forEach(function (q) { if (cooling ? q.Tslv > best.Tslv : q.Tslv < best.Tslv) best = q; });
    best.T = best.Tslv + shiftMix(x, A, B, pPa);
    return best;
  }
  // two-phase split at (T anchored, p) for overall composition z between phases A and B (Rachford-Rice with SLV K-values)
  function flash(z, A, B, T, pPa) {
    z = norm(z);
    var p = pPa * 1e-6, comps = [0, 1, 2].filter(function (i) { return z[i] > 0; });
    var Ts = T - shiftMix(z, A, B, pPa), xa = z.slice(), xb = z.slice(), beta = 0.5, K = [1, 1, 1];
    var a0 = incipient(z, A, B, pPa), b0 = incipient(z, B, A, pPa);
    if (a0) xb = a0.y.slice(); if (b0) xa = b0.y.slice();
    for (var it = 0; it < 200; it++) {
      var fa = slvLnPhi(Ts, p, xa, A), fb = slvLnPhi(Ts, p, xb, B);
      if (!fa || !fb) return null;
      comps.forEach(function (i) { K[i] = Math.exp(fa.lnphi[i] - fb.lnphi[i]); });   // xb/xa
      var lo = 0, hi = 1;
      function rr(bt) { var s = 0; comps.forEach(function (i) { s += z[i] * (K[i] - 1) / (1 + bt * (K[i] - 1)); }); return s; }
      if (rr(0) < 0) beta = 0; else if (rr(1) > 0) beta = 1;
      else { for (var j = 0; j < 80; j++) { var m = 0.5 * (lo + hi); if (rr(m) > 0) lo = m; else hi = m; } beta = 0.5 * (lo + hi); }
      var na = [0, 0, 0], nb = [0, 0, 0], d = 0;
      comps.forEach(function (i) { na[i] = z[i] / (1 + beta * (K[i] - 1)); nb[i] = K[i] * na[i]; });
      na = norm(na); nb = norm(nb);
      comps.forEach(function (i) { d += Math.abs(na[i] - xa[i]) + Math.abs(nb[i] - xb[i]); });
      xa = na; xb = nb; if (d < 1e-11) break;
    }
    return { beta: beta, xa: xa, xb: xb, A: A, B: B };
  }

  /* overall phase picture at (T, p, z): transition temperatures and the stable phase(s) */
  function phaseState(T, pPa, z) {
    z = norm(z);
    var ncomp = z.filter(function (v) { return v > 0; }).length, out = { T: T, p: pPa, z: z, pure: ncomp === 1 };
    if (out.pure) {
      var sp = C[z.indexOf(1)], f = F[sp];
      out.sp = sp;
      out.Tb = pPa < f.pc && pPa >= f.pt ? (satP(sp, pPa) || {}).T : null;
      out.Tm = meltT(sp, pPa);
      out.Ts = subT(sp, pPa);
      if (pPa < f.pt) out.phase = T > out.Ts ? 'vapour' : 'solid';
      else if (out.Tm != null && T < out.Tm) out.phase = 'solid';
      else if (pPa >= f.pc) out.phase = T > f.Tc ? 'supercritical' : 'liquid';
      else out.phase = T > out.Tb ? 'vapour' : T < out.Tb ? 'liquid' : 'saturated';
      return out;
    }
    // mixture: bubble/dew (VLE), liquidus/solidus (SLE), frost/sublimation (SVE)
    out.bub = incipient(z, 'L', 'V', pPa);
    out.dew = incipient(z, 'V', 'L', pPa);
    out.liq = incipient(z, 'L', 'S', pPa);
    out.sol = incipient(z, 'S', 'L', pPa);
    out.frost = incipient(z, 'V', 'S', pPa);
    var Tb = out.bub && out.bub.T, Td = out.dew && out.dew.T, Tl = out.liq && out.liq.T, Tso = out.sol && out.sol.T, Tf = out.frost && out.frost.T;
    var liquidExists = Tb != null && (Tl == null || Tl < Tb);
    out.liquidExists = liquidExists;
    if (liquidExists) {
      if (Td != null && T > Td) out.phase = 'vapour';
      else if (T > Tb) { out.phase = 'vapour + liquid'; out.split = flash(z, 'L', 'V', T, pPa); }
      else if (Tl == null || T > Tl) out.phase = 'liquid';
      else if (Tso != null && T > Tso) { out.phase = 'solid + liquid'; out.split = flash(z, 'L', 'S', T, pPa); }
      else out.phase = 'solid';
    } else {
      var Tup = Tf != null ? Tf : Td;
      if (Tup == null || T > Tup) out.phase = Tup == null && Tb == null ? 'supercritical / single phase' : 'vapour';
      else { out.phase = 'solid (or solid + vapour)'; }
    }
    return out;
  }

  /* ------------------------------------------------------------ optics */
  function gasRefr(sp, lam_nm) {               // molar refractivity (m^3/mol) from the dilute-gas dispersion
    var f = F[sp], q = f.disp, s = Math.pow(lam_nm * 1e-3, -2), nm1 = q.c0;
    for (var i = 0; i < q.B.length; i++) nm1 += q.B[i] / (q.C[i] - s);
    var n = 1 + nm1;
    return (n * n - 1) / (n * n + 2) / f.rho0;
  }
  function poles(sp) { return F[sp].disp.C.map(function (c) { return 1e3 / Math.sqrt(c); }); }   // nm
  // molar refractivity; for argon interpolated linearly in density between the dilute gas and the liquid Sellmeier fit
  function liqRefr(L, lam) {
    var l2 = lam * lam, e = L.a0 + L.aUV * l2 / (l2 - L.lUV * L.lUV) + L.aIR * l2 / (l2 - L.lIR * L.lIR);
    return (e - 1) / (e + 2) / L.rho_ref;
  }
  var ARVAR = 'deap';
  function setArDispersion(v) { ARVAR = v; }
  function refr(sp, lam, rho) {
    var A = gasRefr(sp, lam), L = F[sp].liq_refr_variants ? F[sp].liq_refr_variants[ARVAR] : F[sp].liq_refr;
    if (L) A += (liqRefr(L, lam) - A) * rho / L.rho_ref;
    return A;
  }
  // shortest wavelength (nm) at which each dispersion formula is usable (10 nm above its lowest-lying pole)
  function lamMin(sp) {
    var p = poles(sp), L = F[sp].liq_refr_variants ? F[sp].liq_refr_variants[ARVAR] : null;
    if (L) p.push(L.lUV);
    return Math.max.apply(null, p) + 10;
  }
  function epsOpt(lam, rho, x) {               // optical dielectric constant n^2 (components that absorb at lam are left out)
    var LL = 0; for (var i = 0; i < 3; i++) if (x[i] && lam >= lamMin(C[i])) LL += rho * x[i] * refr(C[i], lam, rho);
    return (1 + 2 * LL) / (1 - LL);
  }
  function epsStatic(rho, x) {                 // Clausius-Mossotti with static polarisabilities
    var s = 0; for (var i = 0; i < 3; i++) s += x[i] * F[C[i]].alpha_static * 1e-30;
    var y = 4 * Math.PI / 3 * s * rho * NAV;
    return (1 + 2 * y) / (1 - y);
  }
  /* optical properties of a single phase. st from props(); opts.conc: include concentration fluctuations */
  function optics(st, lam, phaseHint) {
    var T = st.T, rho = st.rho, x = st.x, e = epsOpt(lam, rho, x), n = Math.sqrt(e);
    var dl = lam * 1e-4, np = Math.sqrt(epsOpt(lam + dl, rho, x)), nm = Math.sqrt(epsOpt(lam - dl, rho, x)), dndl = (np - nm) / (2 * dl);
    var ng = n - lam * dndl;
    // rho (d eps / d rho) at fixed composition with the molar refractivity held at its local value (Lorentz-Lorenz);
    // the density interpolation of the argon refractivity is a bridge between data sets, not a model of local-field effects
    var rhoDe = (e - 1) * (e + 2) / 3;
    var L = lam * 1e-9, pre = 8 * Math.pow(Math.PI, 3) / (3 * Math.pow(L, 4));
    var king = 0, wk = 0;
    for (var i = 0; i < 3; i++) if (x[i] && lam >= lamMin(C[i])) { var a2 = Math.pow(x[i] * refr(C[i], lam, rho), 2); king += a2 * F[C[i]].king; wk += a2; }
    king = wk ? king / wk : 1;
    var hDens = pre * KB * T * st.kT * rhoDe * rhoDe * king;
    var hConc = 0, nc = x.filter(function (v, i) { return v > 0 && lam >= lamMin(C[i]); }).length;
    if (nc > 1) hConc = pre * concFluct(st, lam, phaseHint);
    var h = hDens + hConc;
    var absorbed = C.filter(function (c, i) { return x[i] > 0 && lam < lamMin(c); });
    return { absorbed: absorbed, n: n, eps: e, dndl: dndl, ng: ng, vg: CLIGHT / ng, vp: CLIGHT / n, rhoDe: rhoDe, king: king,
             Lray: 1 / h, LrayDens: 1 / hDens, LrayConc: hConc > 0 ? 1 / hConc : Infinity, epsS: epsStatic(rho, x) };
  }
  // <(delta eps)^2> V / (k T)-free part from composition fluctuations: (1/rho_N) sum_ij de_i de_j RT (H^-1)_ij
  function concFluct(st, lam, phaseHint) {
    var T = st.T, P = st.p, x = st.x, idx = [0, 1, 2].filter(function (i) { return x[i] > 0; }), last = idx[idx.length - 1], ind = idx.slice(0, -1);
    var ph = phaseHint || (st.rho > reducing(x).rhor ? 'liq' : 'vap');
    function at(dx) {                                  // state with x_i += dx_i (i in ind), x_last compensates
      var y = x.slice(), s = 0; ind.forEach(function (i, k) { y[i] += dx[k]; s += dx[k]; }); y[last] -= s;
      if (y.some(function (v) { return v < 0; })) return null;
      var r = densityTP(T, P, y, ph); if (!r) return null;
      return { e: epsOpt(lam, r.rho, y), y: y, st: r };
    }
    // de/dx at constant T, P
    var de = ind.map(function (i, k) {
      var h = Math.max(1e-6, 1e-4 * Math.min(x[i], x[last])), d1 = ind.map(function (_, q) { return q === k ? h : 0; });
      var a = at(d1), b = at(d1.map(function (v) { return -v; }));
      if (a && b) return (a.e - b.e) / (2 * h);
      if (a) return (a.e - epsOpt(lam, st.rho, x)) / h;
      if (b) return (epsOpt(lam, st.rho, x) - b.e) / h;
      return 0;
    });
    // Hessian of molar Gibbs energy: ideal part analytic, the rest numerical with a coarse step (it is smooth)
    var RT = mixR(x) * T, m = ind.length, H = [];
    function gnon(dx) {                                  // g minus RT sum x ln x
      var y = x.slice(), s = 0; ind.forEach(function (i, k) { y[i] += dx[k]; s += dx[k]; }); y[last] -= s;
      var yy = y.map(function (v) { return Math.max(v, 1e-12); });
      var r = densityTP(T, P, yy, ph); if (!r) return NaN;
      var id = 0; yy.forEach(function (v, i) { if (x[i] > 0) id += v * Math.log(v); });
      return r.g - mixR(yy) * T * id;
    }
    var xmin = 1; idx.forEach(function (i) { xmin = Math.min(xmin, x[i]); });
    var hh = Math.min(2e-3, 0.25 * xmin), g0 = gnon(ind.map(function () { return 0; }));
    for (var a = 0; a < m; a++) {
      H.push([]);
      for (var b = 0; b < m; b++) {
        var e1 = ind.map(function (_, q) { return q === a ? hh : 0; }), e2 = ind.map(function (_, q) { return q === b ? hh : 0; });
        var v;
        if (a === b) v = (gnon(e1) - 2 * g0 + gnon(e1.map(function (t) { return -t; }))) / (hh * hh);
        else {
          var pp = gnon(e1.map(function (t, q) { return t + e2[q]; })), pm = gnon(e1.map(function (t, q) { return t - e2[q]; })),
              mp = gnon(e1.map(function (t, q) { return -t + e2[q]; })), mm = gnon(e1.map(function (t, q) { return -t - e2[q]; }));
          v = (pp - pm - mp + mm) / (4 * hh * hh);
        }
        if (!isFinite(v)) v = 0;
        // ideal-mixing part: RT (delta_ab / x_a + 1 / x_last)
        v += RT * ((a === b ? 1 / x[ind[a]] : 0) + 1 / x[last]);
        H[a].push(v);
      }
    }
    var Hi = inv(H); if (!Hi) return 0;
    var s = 0;
    for (a = 0; a < m; a++) for (b = 0; b < m; b++) s += de[a] * de[b] * RT * Hi[a][b];
    return Math.max(s, 0) / (st.rho * NAV);   // (1/rho_N) sum_ij de_i de_j RT (H^-1)_ij, m^3
  }
  function inv(M) {
    var n = M.length;
    if (n === 1) return M[0][0] ? [[1 / M[0][0]]] : null;
    if (n === 2) { var d = M[0][0] * M[1][1] - M[0][1] * M[1][0]; if (!d) return null; return [[M[1][1] / d, -M[0][1] / d], [-M[1][0] / d, M[0][0] / d]]; }
    return null;
  }

  /* solid phase (indicative): SLV volume scaled so the SLV liquid matches the reference liquid at the triple point */
  function solidDensity(T, pPa, x) {
    x = norm(x);
    var m = slvMix(T, x), v = slvVol(T, pPa * 1e-6, m, 'S'); if (v == null) return null;
    var sc = 0;
    for (var i = 0; i < 3; i++) if (x[i]) {
      var f = F[C[i]], u = unit(C[i]);
      if (f._slvScale == null) {
        var vl = slvVol(f.Tt, f.pt * 1e-6, slvMix(f.Tt, u), 'L');
        f._slvScale = vl ? (1e3 / f.rhoLt) / vl : 1;
      }
      sc += x[i] * f._slvScale;
    }
    return 1e3 / (v * sc);          // mol/m^3
  }

  /* curves of the pure-fluid P-T diagram: {sat:{T,p}, melt:{T,p}, sub:{T,p}} */
  function ptCurves(sp, pmax) {
    var f = F[sp], sat = { T: [], p: [] }, melt = { T: [], p: [] }, sub = { T: [], p: [] }, N = 120, k;
    for (k = 0; k <= N; k++) {
      var T = f.Tt + (f.Tc - f.Tt) * (1 - Math.pow(1 - k / N, 1.6));
      if (T >= f.Tc) T = f.Tc - 1e-3;
      var s = satT(sp, T); if (s) { sat.T.push(T); sat.p.push(s.p); }
    }
    sat.T.push(f.Tc); sat.p.push(f.pc);
    var Tm = meltT(sp, pmax) || f.Tt * 2;
    for (k = 0; k <= N; k++) {
      var p = f.pt * Math.pow(pmax / f.pt, k / N), t = meltT(sp, p);
      if (t != null) { melt.T.push(t); melt.p.push(p); }
    }
    for (k = 0; k <= N; k++) { var Ts = f.Tt * (0.55 + 0.45 * k / N); sub.T.push(Ts); sub.p.push(subP(sp, Ts)); }
    return { sat: sat, melt: melt, sub: sub, Tt: f.Tt, pt: f.pt, Tc: f.Tc, pc: f.pc };
  }

  root.ThermoPhysics = {
    ptCurves: ptCurves,
    C: C, init: init, unit: unit, norm: norm, helm: helm, props: props, pressure: pressure, densityTP: densityTP, densityRoots: densityRoots,
    satT: satT, satP: satP, anc: anc, surfaceTension: surfaceTension, transport: transport, transportMix: transportMix,
    meltP: meltP, meltT: meltT, subP: subP, subT: subT, SUB: SUB,
    slvPar: slvPar, slvMix: slvMix, slvVol: slvVol, slvLnPhi: slvLnPhi, slvPure: slvPure, slvShift: slvShift,
    incipient: incipient, flash: flash, phaseState: phaseState, reducing: reducing, mixM: mixM, mixR: mixR,
    gasRefr: gasRefr, refr: refr, lamMin: lamMin, setArDispersion: setArDispersion, poles: poles, epsOpt: epsOpt, epsStatic: epsStatic, optics: optics, solidDensity: solidDensity,
    fluids: function () { return F; }, NAV: NAV, KB: KB
  };
})(typeof window !== 'undefined' ? window : globalThis);
