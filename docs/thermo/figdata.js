/* Figure data for docs/thermo/thermo.tex, computed with the page's own code. Usage: node figdata.js > /tmp/tfd.json */
require('../../assets/thermo-physics.js');
var P = globalThis.ThermoPhysics, fs = require('fs'), path = require('path');
P.init(JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/thermo/fluids.json'))));
var out = {};
// 1. P-T diagrams
out.pt = {}; ['Ar', 'Xe', 'N2'].forEach(function (s) { out.pt[s] = P.ptCurves(s, 1e8); });
// 2. saturated-liquid density and compressibility vs T
out.sat = {};
['Ar', 'Xe', 'N2'].forEach(function (s) {
  var f = P.fluids()[s], r = { T: [], rhoL: [], rhoV: [], kT: [], p: [], L128: [] };
  for (var i = 0; i <= 80; i++) {
    var T = f.Tt + (f.Tc - f.Tt) * 0.995 * i / 80, st = P.satT(s, T);
    r.T.push(T); r.rhoL.push(st.L.rhom / 1000); r.rhoV.push(st.V.rhom / 1000); r.kT.push(st.L.kT * 1e9); r.p.push(st.p);
    var lam = s === 'Ar' ? 128 : s === 'Xe' ? 175 : 400; r.L128.push(P.optics(st.L, lam, 'liq').Lray * 100);
  }
  out.sat[s] = r;
});
// 3. Ar-N2 T-x diagram at 1 atm
var tx = { x: [], bub: [], dew: [], liq: [], sol: [] };
for (var i = 0; i <= 40; i++) {
  var x = i / 40, z = [1 - x, 0, x], g = function (a, b) { var q = P.incipient(z, a, b, 101325); return q ? q.T : null; };
  tx.x.push(x); tx.bub.push(g('L', 'V')); tx.dew.push(g('V', 'L')); tx.liq.push(g('L', 'S')); tx.sol.push(g('S', 'L'));
}
out.tx = tx;
// 4. LAr refractive index and group index vs wavelength, both models, at 89 K saturated liquid
var st89 = P.satT('Ar', 89).L, disp = {};
['deap', 'free'].forEach(function (m) {
  P.setArDispersion(m);
  var d = { lam: [], n: [], ng: [], L: [] };
  for (var l = 118; l <= 700; l += 1) { var o = P.optics(st89, l, 'liq'); d.lam.push(l); d.n.push(o.n); d.ng.push(o.ng); d.L.push(o.Lray * 100); }
  disp[m] = d;
});
P.setArDispersion('deap');
out.disp = disp;
out.ss = { wl: [643.9, 578.0, 546.1, 508.6, 475.3, 435.8, 406.3, 365.0, 361.2], n90: [1.2256, 1.2264, 1.2269, 1.2277, 1.2285, 1.2297, 1.2308, 1.2331, 1.2326] };
// 5. Rayleigh vs wavelength for LXe and LN2
var xe = P.densityTP(170, 2e5, [0, 1, 0], 'liq'), n2 = P.densityTP(77, 101325, [0, 0, 1], 'liq'), ray = { Xe: { lam: [], L: [] }, N2: { lam: [], L: [] } };
for (var l2 = 162; l2 <= 700; l2 += 2) { ray.Xe.lam.push(l2); ray.Xe.L.push(P.optics(xe, l2, 'liq').Lray * 100); }
for (var l3 = 100; l3 <= 700; l3 += 2) { ray.N2.lam.push(l3); ray.N2.L.push(P.optics(n2, l3, 'liq').Lray * 100); }
out.ray = ray;
// 6. Rayleigh in Ar-N2 and Ar-Kr-like mixtures: concentration term vs composition at 85 K, 128 nm (N2)
var conc = {};
[['N2', 2], ['Xe', 1]].forEach(function (q) {
  var c = { x: [], Ld: [], Lc: [], L: [] };
  for (var k = 0; k <= 30; k++) {
    var xn = Math.pow(10, -6 + 5 * k / 30), z = [1 - xn, 0, 0]; z[q[1]] = xn;
    var s = P.densityTP(87, 1.5e5, z, 'liq'), o = P.optics(s, 400, 'liq');
    c.x.push(xn); c.Ld.push(o.LrayDens * 100); c.Lc.push(o.LrayConc * 100); c.L.push(o.Lray * 100);
  }
  conc[q[0]] = c;
});
out.conc = conc;
console.log(JSON.stringify(out));
