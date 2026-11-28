// Data for the reaction-kinematics explainer figures, computed with the page's own code (assets/signals-extra.js).
// node kinfig.js > /tmp/kfd.json && python3 kin_figures.py /tmp/kfd.json
const X = require('../../assets/signals-extra.js');
const NUC = require('../../data/signals/nuclides.json');
const U = 931.49410242, ME = 0.51099895;
function m(key) { const g = NUC[key]; return g[1] * U + g[8] / 1000 - g[0] * ME; }
function curves(o, N = 721) {
  const r = X.kinematics(o), out = { th3: [], T3: [], th4: [], T4: [], nth3: [], nT3: [], nth4: [], nT4: [], c: [] };
  for (let i = 0; i < N; i++) {
    const c = 1 - 2 * i / (N - 1), a = r.lab3(c), b = r.lab4(-c);
    out.c.push(c); out.th3.push(a.th * 180 / Math.PI); out.T3.push(a.T); out.th4.push(b.th * 180 / Math.PI); out.T4.push(b.T);
    if (r.nr) { const p = r.nr.lab(c, 3), q = r.nr.lab(-c, 4); out.nth3.push(p.th * 180 / Math.PI); out.nT3.push(p.T); out.nth4.push(q.th * 180 / Math.PI); out.nT4.push(q.T); }
  }
  out.Q = r.Q; out.T3cm = r.T3cm; out.T4cm = r.T4cm; out.thmax3 = r.thmax3; out.thmax4 = r.thmax4; out.beta = r.beta; out.gamma = r.gamma;
  return out;
}
const a13 = { m1: m('4He'), m2: m('13C'), m3: m('1n'), m4: m('16O'), T1: 5.3 };
const inv = { m1: m('12C'), m2: m('1H'), m3: m('1H'), m4: m('12C'), T1: 120 };
const pp = { m1: m('1H'), m2: m('1H'), m3: m('1H'), m4: m('1H'), T1: 1000 };
// energy distributions of the 13C(a,n) neutron: isotropic, forward-peaked (a1 = 0.6), and isotropic with a 300 keV beam spread
function dist(o, a, dT1) {
  const W = X.legendreW(a), g = X.kinematicsGrid(o, W, dT1, 3000, 61), lo = 4.2, hi = 7.8, nb = 180, bw = (hi - lo) / nb, h = new Array(nb).fill(0);
  for (let j = 0; j < g.n; j++) { const A = g.T3[j] - g.d3[j] / 2, B = g.T3[j] + g.d3[j] / 2;
    for (let q = Math.max(0, Math.floor((A - lo) / bw)); q <= Math.min(nb - 1, Math.floor((B - lo) / bw)); q++) { const ov = Math.min(B, lo + (q + 1) * bw) - Math.max(A, lo + q * bw); if (ov > 0) h[q] += g.w[j] * ov / (B - A); } }
  return { x: h.map((_, q) => lo + (q + 0.5) * bw), y: h.map(v => v / bw) };
}
// relativistic vs classical maximum lab neutron energy for 13C(a,n) as the alpha energy rises
// neutron energy emitted at 90 degrees in the lab, exact vs classical, as the alpha energy rises
function at90(f) { let lo = -1, hi = 1; for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (f(mid).th > Math.PI / 2) lo = mid; else hi = mid; } return f((lo + hi) / 2).T; }
const rel = []; for (let T = 1; T <= 1000; T *= 1.08) { const r = X.kinematics(Object.assign({}, a13, { T1: T })); rel.push([T, at90(c => r.nr.lab(c, 3)) / at90(c => r.lab3(c)) - 1]); }
console.log(JSON.stringify({ a13: curves(a13), inv: curves(inv), pp: curves(pp), d_iso: dist(a13, [], 0), d_fwd: dist(a13, [0.6], 0), d_spread: dist(a13, [], 0.3), rel }));
